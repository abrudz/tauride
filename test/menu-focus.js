const test = require('ava');
const { Key } = require('webdriverio');
const {
  tfw, keys, click, moveTo, parkPointer,
} = require('./_utils');
const { target } = require('./_target');

// The desktop app on macOS has a native menu, which does not take the focus from the page.
const htmlMenuTest = process.platform === 'darwin' && target !== 'zf' ? test.skip : test;
tfw.init({ src: 'se', interpreter: true });
// The tooltip of the language bar covers the menu, and stays open while the pointer is on it.
test.beforeEach((t) => parkPointer(t.context.app.client));

const WAIT = { timeout: 10000, interval: 50 };

const ready = (c) => c.waitUntil(() => c.execute(
  () => D.ide.promptType === 1 && !D.ide.inputOperation
    && !D.ide.pending.length && D.ide.quiescent(),
), { ...WAIT, timeoutMsg: 'no prompt' });
const lastLine = (c) => c.execute(() => {
  const model = D.ide.wins[0].me.getModel();
  return model.getLineContent(model.getLineCount()).trim();
});
// The Workspace Explorer has its state in the menu, so that opening it builds the menu again.
const openPanel = async (c) => {
  await ready(c);
  await c.execute(() => {
    window.builds = 0;
    const { installMenu } = D;
    D.installMenu = (...args) => { installMenu(...args); window.builds += 1; };
    D.prf.wse(1);
  });
  await c.waitUntil(() => c.execute(() => window.builds > 0), { ...WAIT, timeoutMsg: 'the menu was not built again' });
  await ready(c);
};
const type = async (t, c, text) => {
  await keys(c, text);
  try {
    await c.waitUntil(async () => (await lastLine(c)).endsWith(text), WAIT);
  } catch { /* the assertion reports what is there */ }
  const line = await lastLine(c);
  t.true(line.endsWith(text), `the input line is "${line}" after typing "${text}"`);
};
const focusSession = async (t, c) => {
  await c.execute(() => D.ide.wins[0].focus());
  await type(t, c, 'abc');
};
const inMenu = (c, selector, label) => c.waitUntil(() => c.execute((s, text) => {
  const e = [...document.querySelectorAll(s)]
    .find((x) => x.offsetWidth && x.firstElementChild.textContent === text);
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}, selector, label), { ...WAIT, timeoutMsg: `${label} is not in the menu` });
const TOP = '.menu .m-top';
const ITEM = '.menu .m-open .m-box a';

htmlMenuTest('typing goes on in the Session after a menu item is clicked', async (t) => {
  const c = t.context.app.client;
  await openPanel(c);
  await focusSession(t, c);
  await click(c, await inMenu(c, TOP, 'Edit'));
  await click(c, await inMenu(c, ITEM, 'Copy'));
  await type(t, c, 'xyz');
});

htmlMenuTest('typing goes on in the Session after a menu item is chosen with Enter', async (t) => {
  const c = t.context.app.client;
  await openPanel(c);
  await focusSession(t, c);
  await click(c, await inMenu(c, TOP, 'Edit'));
  await moveTo(c, await inMenu(c, ITEM, 'Copy')); // gives the item the focus
  await c.waitUntil(
    () => c.execute(() => /^Copy/.test(document.activeElement.textContent)),
    { ...WAIT, timeoutMsg: 'Copy did not get the focus' },
  );
  await keys(c, Key.Enter);
  await type(t, c, 'xyz');
});
