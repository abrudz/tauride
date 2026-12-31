const test = require('ava');
const {
  tfw, click, doubleClick, keys,
} = require('./_utils');

// The fields of the status bar that can be clicked.
tfw.init({ src: 'se', interpreter: true });

const timeout = 10000;
const ready = (c) => c.waitUntil(() => c.execute(
  () => D.ide.promptReceived && D.ide.promptType === 1
    && !D.ide.pending.length && D.ide.quiescent(),
), { timeout, timeoutMsg: 'the Session is not at a prompt' });
const field = async (c, id) => c.$(`#${id}`);
const panes = (c) => c.execute(() => D.ide.gl.root.getItemsByType('component')
  .map((x) => x.componentName).filter((x) => x !== 'win'));
const shows = (c, id, text) => c.waitUntil(
  () => c.execute((x, y) => I[x].textContent.replace(/\s/g, '') === y, id, text),
  { timeout, timeoutMsg: `${id} does not show ${text}` },
);
// The numbers come one after another, and each one can move the fields beside it. A test that
// points at a field waits until all are there.
const withNumbers = async (c) => {
  await ready(c);
  for (const [id, value] of [
    ['sb_threads', '&:1'], ['sb_dq', '⎕DQ:0'], ['sb_sis', '⎕SI:0'], ['sb_io', '⎕IO:1'], ['sb_ml', '⎕ML:1'],
  ]) await shows(c, id, value);
  await ready(c);
};
// Longer than a double-click may take.
const pause = () => new Promise((resolve) => { setTimeout(resolve, 700); });

test('the numbers are there before a line has been run', async (t) => {
  const c = t.context.app.client;
  const text = await c.execute(() => D.ide.wins[0].me.getValue());
  await withNumbers(c);
  t.is(await c.execute(() => D.ide.wins[0].me.getValue()), text);
});

test('the numbers are up to date when the status bar is shown again', async (t) => {
  const c = t.context.app.client;
  await withNumbers(c);
  await c.execute(() => { D.prf.sbar(0); D.ide.exec(['      ⎕IO←0'], 0); });
  await c.waitUntil(
    () => c.execute(() => D.ide.promptType === 1 && D.ide.wins[0].me.getValue().includes('⎕IO←0')),
    { timeout, timeoutMsg: 'the line did not run' },
  );
  await ready(c);
  await c.execute(() => D.prf.sbar(1));
  await shows(c, 'sb_io', '⎕IO:0');
  t.pass();
});

for (const [id, name, pane, pref] of [
  ['sb_threads', 'the number of threads', 'thr', 'threads'], ['sb_sis', '⎕SI', 'sis', 'sistack'],
]) {
  test(`a click on ${name} shows its pane and another one hides it`, async (t) => {
    const c = t.context.app.client;
    await withNumbers(c);
    t.deepEqual(await panes(c), []);
    await click(c, await field(c, id));
    await c.waitUntil(async () => (await panes(c)).length, { timeout, timeoutMsg: 'no pane opened' });
    t.is((await panes(c)).length, 1, pane);
    t.truthy(await c.execute((x) => D.prf[x](), pref));
    await pause();
    await click(c, await field(c, id));
    await c.waitUntil(async () => !(await panes(c)).length, { timeout, timeoutMsg: 'the pane is still open' });
  });
}

test('a double-click on the number of threads leaves its pane open', async (t) => {
  const c = t.context.app.client;
  await withNumbers(c);
  await doubleClick(c, await field(c, 'sb_threads'));
  await pause();
  t.is((await panes(c)).length, 1);
});

test('a double-click on ⎕IO switches it between 1 and 0 without a line in the Session', async (t) => {
  const c = t.context.app.client;
  await withNumbers(c);
  const io = await field(c, 'sb_io');
  const text = await c.execute(() => D.ide.wins[0].me.getValue());
  for (const value of [0, 1]) {
    await doubleClick(c, io);
    await shows(c, 'sb_io', `⎕IO:${value}`);
    await pause();
    await ready(c);
  }
  t.is(await c.execute(() => D.ide.wins[0].me.getValue()), text);
});

test('a double-click on ⎕IO changes the one that a suspended function has made its own', async (t) => {
  const c = t.context.app.client;
  await ready(c);
  await c.execute(() => D.ide.exec(["      ⎕FX 'ownIO;⎕IO' '⎕IO←0' '∘'", '      ownIO'], 0));
  await shows(c, 'sb_sis', '⎕SI:1');
  await shows(c, 'sb_io', '⎕IO:0');
  await ready(c);
  const io = await field(c, 'sb_io');
  await doubleClick(c, io);
  await shows(c, 'sb_io', '⎕IO:1');
  await ready(c);
  await c.execute(() => D.ide.exec(['      →'], 0));
  await shows(c, 'sb_sis', '⎕SI:0');
  await c.execute(() => D.ide.exec(["      ⎕←'global',⎕IO"], 0));
  await c.waitUntil(
    () => c.execute(() => D.ide.wins[0].me.getValue().includes('global 1')),
    { timeout, timeoutMsg: 'the global ⎕IO is not 1' },
  );
  t.pass();
});

test('a single click on ⎕IO does not change it', async (t) => {
  const c = t.context.app.client;
  await withNumbers(c);
  await click(c, await field(c, 'sb_io'));
  await pause();
  await ready(c);
  t.is(await c.execute(() => I.sb_io.textContent.replace(/\s/g, '')), '⎕IO:1');
});

test('a click on the status bar leaves the keyboard in the Session', async (t) => {
  const c = t.context.app.client;
  await withNumbers(c);
  await c.execute(() => D.ide.wins[0].me.focus());
  for (const id of ['sb_ml', 'sb_io', 'sb_threads']) await click(c, await field(c, id));
  await pause();
  await keys(c, 'typed');
  await c.waitUntil(
    () => c.execute(() => D.ide.wins[0].me.getValue().trimEnd().endsWith('typed')),
    { timeout, timeoutMsg: 'the Session did not get the keys' },
  );
  t.pass();
});
