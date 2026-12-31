// Clicks on the busy icon in the status bar.
const test = require('ava');
const {
  tfw, click, doubleClick, moveTo,
} = require('./_utils');

tfw.init({ src: 'se', interpreter: true });

const TIMEOUT = 10000;

const prompt = (c, type) => c.waitUntil(
  () => c.execute((x) => D.ide.promptType === x && D.ide.quiescent()
    && !(x && D.ide.inputOperation), type),
  { timeout: TIMEOUT, timeoutMsg: `no prompt type ${type}` },
);
const run = async (c, ...lines) => {
  for (const line of lines) {
    await prompt(c, 1);
    await c.execute((x) => D.ide.exec([`      ${x}`], 0), line);
  }
};
// Notes the interrupts that Ride sends from now on.
const watch = (c) => c.execute(() => {
  window.interrupts = [];
  const { send } = D;
  D.send = (name, x) => {
    if (/Interrupt$/.test(name)) window.interrupts.push(name);
    send(name, x);
  };
});
const interrupts = (c) => c.execute(() => window.interrupts);
const icon = (c) => c.$('#sb_busy_icon');
const session = (c) => c.execute(() => D.ide.wins[0].me.getModel().getLinesContent());

test('a click on the busy icon is a weak interrupt', async (t) => {
  const c = t.context.app.client;
  await run(c, "⎕FX 'loop' '→1'", 'loop');
  await prompt(c, 0);
  await watch(c);
  await click(c, await icon(c));
  await prompt(c, 1);
  t.deepEqual(await interrupts(c), ['WeakInterrupt']);
  t.true((await session(c)).includes('loop[1]'), 'the function is suspended');
});

test('a double-click on the busy icon is a strong interrupt', async (t) => {
  const c = t.context.app.client;
  // The function goes on after a weak interrupt. The interpreter reports a strong interrupt that
  // reaches the end of a line as a weak one, so nearly all of the time goes to a primitive.
  await run(
    c,
    "⎕FX 'loop' ':Repeat' ':Trap 1002' ':Repeat' 'z←+/?1e6⍴0' ':Until 0' ':EndTrap' ':Until 0'",
    'loop',
  );
  await prompt(c, 0);
  await watch(c);
  await doubleClick(c, await icon(c));
  await prompt(c, 1);
  t.is((await interrupts(c)).at(-1), 'StrongInterrupt');
  t.true((await session(c)).some((x) => x.startsWith('loop[')), 'the function is suspended');
});

test('a click on the icon does nothing when the interpreter is not busy', async (t) => {
  const c = t.context.app.client;
  await run(c, 'a←⎕');
  await prompt(c, 2);
  await watch(c);
  await doubleClick(c, await icon(c));
  await c.execute(() => D.ide.exec(['      1'], 0));
  await prompt(c, 1);
  await doubleClick(c, await icon(c));
  t.deepEqual(await interrupts(c), []);
});

test('a click on the busy icon leaves the focus in the Session', async (t) => {
  const c = t.context.app.client;
  await run(c, "⎕FX 'loop' '→1'");
  await prompt(c, 1);
  await c.execute(() => { D.ide.wins[0].focus(); });
  await c.waitUntil(() => c.execute(() => D.ide.wins[0].me.hasTextFocus()), { timeout: TIMEOUT });
  await c.execute(() => {
    window.left = 0;
    D.ide.wins[0].me.onDidBlurEditorText(() => { window.left += 1; });
    D.ide.exec(['      ⎕DL 2'], 0);
  });
  await prompt(c, 0);
  await click(c, await icon(c));
  t.is(await c.execute(() => window.left), 0);
});

test('the tooltip of the icon names the clicks only while the interpreter is busy', async (t) => {
  const c = t.context.app.client;
  const title = () => c.execute(() => I.sb_busy.title);
  await prompt(c, 1);
  t.is(await title(), 'Ready');
  await run(c, '⎕DL 1');
  await prompt(c, 0);
  t.is(await title(), 'Busy (click for a weak interrupt, double-click for a strong one)');
  await prompt(c, 1);
  t.is(await title(), 'Ready');
});

test('the busy icon is a stop sign while the pointer is on it or on its text', async (t) => {
  const c = t.context.app.client;
  const shows = async (name) => {
    const drawn = () => c.execute(() => [...document.querySelectorAll('#sb_busy_icon svg')]
      .filter((x) => x.getBoundingClientRect().width > 0).map((x) => x.dataset.icon));
    await c.waitUntil(async () => `${await drawn()}` === name, { timeout: 5000 })
      .catch(() => {}); // the assertion shows what is there
    t.deepEqual(await drawn(), [name]);
  };
  await prompt(c, 1);
  await moveTo(c, await icon(c));
  await shows('check-circle');
  await run(c, "⎕FX 'loop' '→1'", 'loop');
  await prompt(c, 0);
  await shows('stop-circle');
  await moveTo(c, await c.$('#sb_io'));
  await shows('clock');
  await moveTo(c, await c.$('#sb_input_state'));
  await shows('stop-circle');
});
