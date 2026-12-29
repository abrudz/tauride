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
// The prompt type is 3 before and after each line of unfinished input, so only a count of the
// prompts tells that the interpreter has answered.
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
const enter = async (c, line, type) => {
  const typed = `      ${line}`;
  await c.waitUntil(() => c.execute(() => D.ide.promptType && D.ide.quiescent()), { timeout: TIMEOUT, timeoutMsg: 'no prompt' });
  await c.execute(() => D.ide.wins[0].focus());
  await keys(c, line);
  await c.waitUntil(async () => (await lastLines(c, 1))[0] === typed, { timeout: TIMEOUT, timeoutMsg: `${line} was not typed` });
  const before = await prompts(c);
  await keys(c, Key.Enter);
  await c.waitUntil(() => c.execute((n, expected) => window.promptCount > n
    && D.ide.promptType === expected && D.ide.quiescent(), before, type), { timeout: TIMEOUT, timeoutMsg: `${line} did not lead to prompt type ${type}` });
};
const ends = async (t, expected) => {
  const c = t.context.app.client;
  await c.waitUntil(
    async () => JSON.stringify(await lastLines(c, expected.length)) === JSON.stringify(expected),
    { timeout: TIMEOUT },
  ).catch(() => {}); // the assertion shows what is there
  t.deepEqual(await lastLines(c, expected.length), expected);
};

test('a loop that is entered on three lines runs once it is complete', async (t) => {
  const c = t.context.app.client;
  await enter(c, ':For i :In 5 6', 3);
  await enter(c, 'i,i+1', 3);
  await enter(c, ':EndFor', 1);
  await ends(t, ['5 6', '6 7', '      ']);
});

test('an array that is entered on two lines has two rows', async (t) => {
  const c = t.context.app.client;
  await c.execute(() => D.prf.autoCloseBrackets(0));
  await enter(c, '[1 2 3', 3);
  await enter(c, '4 5 6]', 1);
  await ends(t, ['1 2 3', '4 5 6', '      ']);
});
