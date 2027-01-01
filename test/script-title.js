const test = require('ava');
const { tfw } = require('./_utils');

// The title of an editor or a tracer of a script, whose source can have several namespaces and
// classes.
tfw.init({ src: 'se', interpreter: true, prefs: { sqp: '0' } });

const NAMESPACES = [
  ':Namespace first', 'a←1', ':EndNamespace', ':Namespace second', '∇ stops', '∘', '∇', ':EndNamespace',
];
const CLASSES = [':Class first', ':EndClass', ':Class second', ':EndClass'];
const timeout = 10000;
const ready = (c) => c.waitUntil(() => c.execute(
  () => D.ide.promptReceived && D.ide.promptType === 1 && !D.ide.inputOperation
    && !D.ide.pending.length && D.ide.quiescent() && !D.ide.silex.running(),
), { timeout, timeoutMsg: 'the Session is not at a prompt' });
const run = async (c, text) => {
  await ready(c);
  await c.execute((s) => D.ide.exec([`      ${s}`], 0), text);
};
const shown = async (c) => {
  await c.waitUntil(() => c.execute(() => D.ide.quiescent()
    && Object.values(D.ide.wins).some((w) => w.id && w.oText && !w.firstOpen)), {
    timeout, timeoutMsg: 'no window opened',
  });
};
const open = async (c, source, name) => {
  await run(c, `{}2⎕FIX ${source.map((line) => `'${line}'`).join(' ')}`);
  await run(c, `)ED ${name}`);
  await shown(c);
};
// The name is the last word: the glyph of a type can come before it.
const title = (c) => c.execute(() => [...document.querySelectorAll('.lm_tab .lm_title')]
  .map((x) => x.textContent.split(' ').pop()).filter((x) => x !== 'Session').join());
const rename = (c) => c.execute(() => {
  const { me } = Object.values(D.ide.wins).find((w) => w.id);
  const end = me.getModel().getLineMaxColumn(1);
  me.executeEdits('test', [{ range: new monaco.Range(1, end, 1, end), text: 'Renamed' }]);
});

for (const [kind, source] of [['namespace', NAMESPACES], ['class', CLASSES]]) {
  test(`the editor of the second ${kind} of a source has its name`, async (t) => {
    const c = t.context.app.client;
    await open(c, source, 'second');
    t.is(await title(c), 'second');
    await rename(c);
    t.is(await title(c), 'second', 'after a change of the first name');
  });
}

test('the tracer of a function in the second namespace has the name of the namespace', async (t) => {
  const c = t.context.app.client;
  await run(c, `{}2⎕FIX ${NAMESPACES.map((line) => `'${line}'`).join(' ')}`);
  await run(c, 'second.stops');
  await shown(c);
  t.is(await title(c), 'second');
});

test('the title of the first namespace follows its name in the text', async (t) => {
  const c = t.context.app.client;
  await open(c, NAMESPACES, 'first');
  t.is(await title(c), 'first');
  await rename(c);
  t.is(await title(c), 'firstRenamed');
});
