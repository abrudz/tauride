const test = require('ava');
const { tfw, keys } = require('./_utils');

tfw.init({ src: 'se', interpreter: true });

// Native keys arrive after the call that sends them has returned.
const typed = (c, text) => c.waitUntil(() => c.execute((s) => {
  const model = D.ide.wins[0].me.getModel();
  return model.getLineContent(model.getLineCount()).trim() === s;
}, text), { timeout: 10000, timeoutMsg: `The input line is not ${text}` });

const shown = (name) => !!D.ide[name] && document.body.contains(D.ide[name].dom);

// Adding or removing a panel re-parents the session's DOM (#326).
for (const name of ['wse', 'threads', 'sistack']) {
  test(`typing still reaches the session when the ${name} panel is switched on and off`, async (t) => {
    const c = t.context.app.client;
    const inSession = () => c.execute(
      () => document.hasFocus() && D.ide.wins[0].dom.contains(document.activeElement),
    );
    await c.execute((x) => { D.prf[x](0); D.ide.wins[0].focus(); }, name);
    await c.waitUntil(inSession, { timeout: 10000, timeoutMsg: 'The session did not take the focus' });
    await c.waitUntil(async () => !(await c.execute(shown, name)));

    await c.execute((x) => D.prf[x](1), name);
    await c.waitUntil(() => c.execute(shown, name));
    t.true(await inSession(), 'the session keeps the focus when the panel opens');
    await keys(c, 'abc');
    await typed(c, 'abc');

    await c.execute((x) => D.prf[x](0), name);
    await c.waitUntil(async () => !(await c.execute(shown, name)));
    t.true(await inSession(), 'the session keeps the focus when the panel closes');
    await keys(c, 'def');
    await typed(c, 'abcdef');
  });
}

// The main window holds the keyboard, but the editor used last is in a floating window.
test('the session gets the focus back when a panel closes and the last used editor is floating', async (t) => {
  const c = t.context.app.client;
  const inSession = () => c.execute(
    () => document.hasFocus() && D.ide.wins[0].dom.contains(document.activeElement),
  );
  await c.execute(() => { D.prf.wse(1); });
  await c.waitUntil(() => c.execute(shown, 'wse'));
  await c.execute(() => {
    D.ide.wins[0].focus();
    D.ide.getMRUWin = () => ({ bwId: 1, me: {}, focus() {} });
  });
  await c.waitUntil(inSession, { timeout: 10000, timeoutMsg: 'The session did not take the focus' });
  await c.execute(() => { D.prf.wse(0); });
  await c.waitUntil(async () => !(await c.execute(shown, 'wse')));
  t.true(await inSession());
  await keys(c, 'abc');
  await typed(c, 'abc');
});
