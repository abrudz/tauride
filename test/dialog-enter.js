const test = require('ava');
const { Key } = require('webdriverio');
const { tfw, keys } = require('./_utils');
const { target } = require('./_target');

tfw.init({ src: 'se', interpreter: true });

// Opens Preferences on a tab and leaves the client on its page.
const open = async (c, tab) => {
  await c.execute((x) => { D.prf_ui(x); }, tab);
  if (target !== 'zf') {
    await c.waitUntil(() => c.execute(() => !!(D.prf_bw && D.prf_bw.socket)), { timeout: 10000 });
    await c.switchToWindow(await c.execute(() => D.prf_bw.win.label));
    await c.execute(() => window.__TAURI__.window.getCurrentWindow().setFocus());
  }
  await (await c.$('#prf_dlg')).waitForDisplayed();
  await c.waitUntil(() => c.execute(
    (x) => document.hasFocus() && document.getElementById(x).contains(document.activeElement),
    tab,
  ), { timeoutMsg: `The ${tab} tab did not take focus` });
};
const closed = async (c, main) => {
  if (target !== 'zf') {
    await c.waitUntil(() => c.execute(
      async () => !(await window.__TAURI__.window.getCurrentWindow().isVisible()),
    ), { timeoutMsg: 'Enter did not close Preferences' });
    await c.switchToWindow(main);
    return;
  }
  await c.waitUntil(() => c.execute(() => I.prf_dlg.hidden), { timeoutMsg: 'Enter did not close Preferences' });
};
const shown = (c) => c.execute(() => !I.prf_dlg.hidden);

test('Enter in Preferences presses OK', async (t) => {
  const c = t.context.app.client;
  const main = target === 'zf' ? null : await c.getWindowHandle();
  const lines = await c.execute(() => D.ide.wins[0].me.getModel().getLineCount());

  await open(c, 'code'); // focus is on a checkbox
  const before = await c.execute(() => I.code_mb.checked);
  await c.execute(() => I.code_mb.click());
  await keys(c, Key.Enter);
  await closed(c, main);
  await c.waitUntil(
    () => c.execute((x) => !!D.prf.matchBrackets() !== x, before),
    { timeoutMsg: 'The changed setting was not saved' },
  );

  await open(c, 'title'); // focus is in a text field
  await keys(c, Key.Enter);
  await closed(c, main);
  await open(c, 'col'); // focus is on a drop-down list
  await keys(c, Key.Enter);
  await closed(c, main);
  t.is(await c.execute(() => D.ide.wins[0].me.getModel().getLineCount()), lines, 'the session got no Enter');
});

test('the button that Enter presses differs from the others by a line inside its edge', async (t) => {
  const c = t.context.app.client;
  await open(c, 'code');
  const look = () => c.execute(() => [I.prf_dlg_ok, I.prf_dlg_cancel].map((e) => {
    const s = getComputedStyle(e);
    return {
      colours: [s.color, s.backgroundColor],
      outline: s.outlineStyle === 'none' ? null : { colour: s.outlineColor, inside: parseFloat(s.outlineOffset) < 0 },
      shadow: s.boxShadow.includes('inset'),
    };
  }));
  const [ok, cancel] = await look();
  t.deepEqual(ok.colours, cancel.colours);
  t.deepEqual(ok.outline, { colour: ok.colours[0], inside: true });
  t.is(cancel.outline, null);
  await c.execute(() => I.prf_dlg_ok.focus());
  await keys(c, Key.Shift); // the browser shows the focus once the keyboard is in use
  const [focused] = await look();
  t.false(focused.outline.inside, 'the focus has its own outline');
  t.true(focused.shadow, 'the line stays while the button has the focus');
});

test('Enter keeps its own use in Preferences', async (t) => {
  const c = t.context.app.client;
  await open(c, 'pmenu');
  const menu = await c.execute(() => I.pmenu_ta.value);
  await keys(c, Key.Enter);
  t.true(await shown(c), 'the menu text takes a new line');
  t.is(await c.execute(() => I.pmenu_ta.value), `\n${menu}`);

  const tab = (x) => c.execute((id) => { $(`#prf_nav a[href$=${id}]`).mousedown(); }, x);
  await tab('shc');
  await c.execute(() => document.querySelector('#shc .shc_add').click());
  await c.waitUntil(() => c.execute(() => !!document.activeElement.closest('.monaco-editor')));
  await keys(c, Key.Enter);
  t.true(await shown(c), 'the new shortcut is Enter');

  await tab('col');
  await c.execute(() => { I.col_cln.click(); I.col_ren.click(); });
  await c.waitUntil(() => c.execute(() => document.activeElement === I.col_new_name));
  await keys(c, Key.Enter);
  t.true(await shown(c), 'the scheme is renamed');

  await c.execute(() => I.prf_dlg_cancel.focus());
  await keys(c, Key.Enter);
  if (target === 'zf') t.false(await shown(c), 'the focused Cancel button is pressed');
});
