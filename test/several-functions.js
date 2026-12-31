const test = require('ava');
const { tfw } = require('./_utils');

// The editor and the tracer of a function whose source has other functions too. They show the whole
// source.
tfw.init({ src: 'se', interpreter: true, prefs: { sqp: '0' } });

const SOURCE = [
  '∇ r←fA;a', // 1
  '  a←1',
  '  :If a',
  '      r←a',
  '  :EndIf',
  '∇', // 6
  '',
  '∇ r←fB', // 8
  '  a←2',
  '  r←a',
  '∇', // 11
];
const timeout = 10000;

const ready = (c) => c.waitUntil(() => c.execute(
  () => D.ide.promptReceived && D.ide.promptType === 1 && !D.ide.inputOperation
    && !D.ide.pending.length && D.ide.quiescent() && !D.ide.silex.running(),
), { timeout, timeoutMsg: 'the Session is not at a prompt' });
const run = async (c, text) => {
  await ready(c);
  await c.execute((s) => D.ide.exec([`      ${s}`], 0), text);
};
const fix = (c) => run(c, `{}2⎕FIX ${SOURCE.map((line) => `'${line}'`).join(' ')}`);
const shown = async (c, tracer) => {
  await c.waitUntil(() => c.execute((tc) => D.ide.quiescent()
    && Object.values(D.ide.wins)
      .some((w) => w.id && !!w.tc === tc && w.oText && !w.firstOpen), tracer), {
    timeout, timeoutMsg: `no ${tracer ? 'tracer' : 'editor'} opened`,
  });
};
const open = async (c, name) => {
  await fix(c);
  await run(c, `)ED ${name}`);
  await shown(c, false);
};
const command = (c, name) => c.execute((x) => {
  const w = Object.values(D.ide.wins).find((e) => e.id);
  w.focus();
  D.commands[x](w.me);
}, name);
// The colours of these words, where they are first in the text.
const colours = (c, words) => c.execute((list) => {
  const { me } = Object.values(D.ide.wins).find((w) => w.id);
  const spans = [...me.getDomNode().querySelectorAll('.view-line span span')];
  return list.map((word) => {
    const span = spans.find((x) => x.textContent.replace(/\u00a0/g, ' ').trim() === word);
    return span ? getComputedStyle(span).color : null;
  });
}, words);
const areColoured = async (t) => {
  const c = t.context.app.client;
  const [keyword, number] = [':If', '1'];
  await c.waitUntil(async () => {
    const [a, b] = await colours(c, [keyword, number]);
    return a && b && a !== b;
  }, { timeout: 5000 }).catch(() => {}); // the assertions show what is there
  const [a, b] = await colours(c, [keyword, number]);
  t.truthy(a, `${keyword} has a colour of its own`);
  t.truthy(b, `${number} has a colour of its own`);
  t.not(a, b);
};

test('the editor has syntax colouring', async (t) => {
  await open(t.context.app.client, 'fA');
  await areColoured(t);
});

test('the tracer has syntax colouring', async (t) => {
  const c = t.context.app.client;
  await fix(c);
  await run(c, "1 ⎕STOP'fB'");
  await run(c, 'fB');
  await shown(c, true);
  await areColoured(t);
});

test('each function can be folded, and the blocks in it', async (t) => {
  const c = t.context.app.client;
  await open(c, 'fA');
  const folds = () => c.execute(async () => {
    const { me } = Object.values(D.ide.wins).find((w) => w.id);
    const model = await me.getContribution('editor.contrib.folding')?.getFoldingModel();
    const regions = model ? model.regions : { length: 0 };
    return Array.from({ length: regions.length }, (_, i) => [
      regions.getStartLineNumber(i), regions.getEndLineNumber(i),
    ]);
  });
  await c.waitUntil(async () => (await folds()).length, { timeout: 5000 }).catch(() => {});
  t.deepEqual(await folds(), [[1, 6], [3, 5], [8, 11]]);
});

test('each line of a function has its number in the source and in the function', async (t) => {
  const c = t.context.app.client;
  await open(c, 'fA');
  const numbers = () => c.execute(() => {
    const { me } = Object.values(D.ide.wins).find((w) => w.id);
    return [...me.getDomNode().querySelectorAll('.line-numbers')]
      .map((x) => [x.getBoundingClientRect().top, x.textContent.replace(/\u00a0/g, ' ').trim()])
      .sort(([a], [b]) => a - b).map(([, text]) => text);
  });
  const expected = [
    '[0] [0]', '[1] [1]', '[2] [2]', '[3] [3]', '[4] [4]', '[5] [5]', '[6]',
    '[7] [0]', '[8] [1]', '[9] [2]', '[10] [3]',
  ];
  await c.waitUntil(async () => (await numbers()).join() === expected.join(), { timeout: 5000 })
    .catch(() => {}); // the assertion shows what is there
  t.deepEqual(await numbers(), expected);
});

test('a stop on a line stops the function that has the line', async (t) => {
  const c = t.context.app.client;
  await open(c, 'fA');
  await c.execute(() => Object.values(D.ide.wins).find((w) => w.id).me
    .setPosition({ lineNumber: 10, column: 1 }));
  await command(c, 'BP');
  await command(c, 'FX');
  await ready(c);
  const stops = (name) => c.execute((x) => D.silex(`⍕⎕STOP'${x}'`).then((y) => `${y}`.trim()), name);
  t.is(await stops('fB'), '2');
  t.is(await stops('fA'), '');
});

test('the title is the name that was opened, whatever the first line is', async (t) => {
  const c = t.context.app.client;
  await open(c, 'fB');
  // The name is the last word: the glyph of a type can come before it.
  const title = () => c.execute(() => [...document.querySelectorAll('.lm_tab .lm_title')]
    .map((x) => x.textContent.split(' ').pop()).filter((x) => x !== 'Session').join());
  t.is(await title(), 'fB');
  await c.execute(() => Object.values(D.ide.wins).find((w) => w.id).me
    .executeEdits('test', [{ range: new monaco.Range(1, 1, 1, 9), text: '∇ r←other' }]));
  t.is(await title(), 'fB');
});

test('the cursor starts at the function that was opened', async (t) => {
  const c = t.context.app.client;
  await open(c, 'fB');
  t.is(await c.execute(() => Object.values(D.ide.wins).find((w) => w.id).me
    .getPosition().lineNumber), 8);
});
