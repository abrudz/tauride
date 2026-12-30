// The interpreter echoes an input line in blocks of 512 characters. The last one ends the line.
const test = require('ava');
const { Key } = require('webdriverio');
const { tfw, keys } = require('./_utils');

tfw.init({ src: 'se', interpreter: true });

const TIMEOUT = 10000;

const lastLines = (c, n) => c.execute((count) => {
  const model = D.ide.wins[0].me.getModel();
  const last = model.getLineCount();
  return Array.from({ length: count }, (_, i) => model.getLineContent(last - count + 1 + i));
}, n);
// The prompt type can be the same before and after a line, so only a count of the prompts tells
// that the interpreter has answered.
const prompts = (c) => c.execute(() => {
  if (window.promptCount === undefined) {
    window.promptCount = 0;
    const { recv } = D;
    D.recv = (name, x) => {
      if (name === 'SetPromptType' && x.type) window.promptCount += 1;
      recv(name, x);
    };
  }
  return window.promptCount;
});
const ready = (c) => c.waitUntil(
  () => c.execute(() => D.ide.promptType && D.ide.quiescent()),
  { timeout: TIMEOUT, timeoutMsg: 'no prompt' },
);
const pressEnter = async (c, type) => {
  const before = await prompts(c);
  await keys(c, Key.Enter);
  await c.waitUntil(() => c.execute((n, expected) => window.promptCount > n
    && D.ide.promptType === expected && D.ide.quiescent(), before, type), { timeout: TIMEOUT, timeoutMsg: `no prompt type ${type}` });
};
const enter = async (c, line, type = 1) => {
  await ready(c);
  await c.execute((text) => { D.ide.wins[0].focus(); D.ide.wins[0].insert(text); }, line);
  await pressEnter(c, type);
};
const ends = async (t, expected) => {
  const c = t.context.app.client;
  await c.waitUntil(
    async () => JSON.stringify(await lastLines(c, expected.length)) === JSON.stringify(expected),
    { timeout: TIMEOUT },
  ).catch(() => {}); // the assertion shows what is there
  t.deepEqual(await lastLines(c, expected.length), expected);
};

test('a line of more than 512 characters stays in the Session as it was entered', async (t) => {
  const line = `⍴'${'a'.repeat(520)}'`;
  await enter(t.context.app.client, line);
  await ends(t, [`      ${line}`, '520', '      ']);
});

test('a line that fills a block to its last character stays as it was entered', async (t) => {
  const line = `⍴'${'a'.repeat(503)}'`; // 512 characters with the indent
  await enter(t.context.app.client, line);
  await ends(t, [`      ${line}`, '503', '      ']);
});

test('Enter on an earlier line of more than 512 characters runs the whole line', async (t) => {
  const c = t.context.app.client;
  const line = `⍴'${'a'.repeat(520)}'`;
  await enter(c, line);
  await ready(c);
  await c.execute(() => {
    const { me } = D.ide.wins[0];
    me.setPosition({ lineNumber: me.getModel().getLineCount() - 2, column: 7 });
  });
  await pressEnter(c, 1);
  await ends(t, [`      ${line}`, '520', `      ${line}`, '520', '      ']);
});

test('a line of more than 512 characters stays as it was entered in multi-line input', async (t) => {
  const c = t.context.app.client;
  const line = `    x←'${'b'.repeat(520)}'`;
  await enter(c, 'f←{', 3);
  await enter(c, line, 3);
  await enter(c, '    ⍴x', 3);
  await enter(c, '}', 1);
  await ends(t, ['      f←{', `      ${line}`, '          ⍴x', '      }', '      ']);
});

test('an answer of more than 512 characters to ⍞ stays as it was entered', async (t) => {
  const c = t.context.app.client;
  await enter(c, "⍞←'Name: ' ⋄ x←⍞", 4);
  await enter(c, 'c'.repeat(520), 1);
  await ends(t, [`Name: ${'c'.repeat(520)}`, '      ']);
});
