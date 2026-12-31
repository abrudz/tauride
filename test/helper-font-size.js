const test = require('ava');
const { Key } = require('webdriverio');
const { tfw, keys } = require('./_utils');
const { tauriOnly } = require('./_target');

// The browser version has neither the Protocol Log nor Status Output.
const tauriTest = tauriOnly(test, 'helper windows');

tfw.init({ src: 'se', interpreter: true });

const TIMEOUT = 10000;

const openLog = async (c) => {
  const handles = await c.getWindowHandles();
  await c.execute(() => D.commands.LOG());
  await c.waitUntil(
    async () => (await c.getWindowHandles()).length > handles.length,
    { timeout: TIMEOUT, timeoutMsg: 'the log did not open' },
  );
  const main = await c.getWindowHandle();
  const log = (await c.getWindowHandles()).find((x) => !handles.includes(x));
  // The log starts with the messages so far, before those that a test adds.
  await c.switchToWindow(log);
  await c.waitUntil(
    () => c.execute(() => !!document.querySelector('textarea[readonly]')?.value),
    { timeout: TIMEOUT, timeoutMsg: 'the log is empty' },
  );
  await c.switchToWindow(main);
  return log;
};
const openStatus = async (c, messages) => {
  await c.execute(() => D.prf.statusWindow(1));
  await c.waitUntil(() => c.execute(() => !!(D.stw_bw && D.stw_bw.socket)), {
    timeout: TIMEOUT, timeoutMsg: 'the status output did not open',
  });
  await c.execute((n) => {
    for (let i = 0; i < n; i++) D.ide.handlers.StatusOutput({ text: `message ${i}`, flags: 1 });
  }, messages);
  return c.execute(() => D.stw_bw.win.label);
};
// The font size of the text in a window, and of a button.
const sizes = async (c, handle) => {
  await c.switchToWindow(handle);
  return c.execute(() => ['textarea[readonly], #status', 'button']
    .map((x) => parseFloat(getComputedStyle(document.querySelector(x)).fontSize)));
};
const hasSize = async (c, handle, size) => {
  await c.waitUntil(async () => (await sizes(c, handle))[0] === size, {
    timeout: TIMEOUT, timeoutMsg: `the text did not get the size ${size}`,
  });
};
const setZoom = async (c, main, zoom) => {
  await c.switchToWindow(main);
  await c.execute((z) => D.prf.zoom(z), zoom);
};
const zoomIs = async (c, main, zoom, message) => {
  await c.switchToWindow(main);
  await c.waitUntil(() => c.execute((z) => D.prf.zoom() === z, zoom), {
    timeout: TIMEOUT, timeoutMsg: `${message}: not ${zoom}`,
  });
};

tauriTest('the Protocol Log and Status Output have the font size of the Session', async (t) => {
  const c = t.context.app.client;
  const main = await c.getWindowHandle();
  await setZoom(c, main, 4);
  const windows = [await openLog(c), await openStatus(c, 1)];
  for (const x of windows) await hasSize(c, x, 20);
  const [, button] = await sizes(c, windows[0]);
  await setZoom(c, main, 12);
  for (const x of windows) await hasSize(c, x, 48);
  t.true((await sizes(c, windows[0]))[1] > 2 * button, 'the buttons grow too');
  await setZoom(c, main, -10);
  for (const x of windows) await hasSize(c, x, 6);
});

for (const [name, open] of [['the Protocol Log', openLog], ['Status Output', (c) => openStatus(c, 3)]]) {
  tauriTest(`the wheel with Ctrl changes the font size from ${name}`, async (t) => {
    const c = t.context.app.client;
    const main = await c.getWindowHandle();
    const handle = await open(c);
    await hasSize(c, handle, 16);
    const wheel = async (deltaY, modifiers) => {
      await c.switchToWindow(handle);
      return c.execute((y, more) => !document.querySelector('textarea[readonly], #status')
        .dispatchEvent(new WheelEvent('wheel', {
          deltaY: y, bubbles: true, cancelable: true, ...more,
        })), deltaY, modifiers);
    };
    t.true(await wheel(-100, { ctrlKey: true }));
    await zoomIs(c, main, 1, 'wheel up');
    await hasSize(c, handle, 17);
    await wheel(100, { ctrlKey: true });
    await zoomIs(c, main, 0, 'wheel down');
    t.false(await wheel(100, {}), 'the wheel alone scrolls');
    t.false(await wheel(100, { ctrlKey: true, shiftKey: true }));
    await zoomIs(c, main, 0, 'other wheel events');
  });

  tauriTest(`the shortcuts for the font size work in ${name}, also changed ones`, async (t) => {
    const c = t.context.app.client;
    const main = await c.getWindowHandle();
    const handle = await open(c);
    await hasSize(c, handle, 16);
    const type = async (...stroke) => {
      await c.switchToWindow(handle);
      await c.execute(() => {
        window.focus();
        document.querySelector('textarea[readonly], #status').focus();
      });
      await keys(c, ...stroke);
    };
    const modifier = process.platform === 'darwin' ? Key.Command : Key.Control;
    await type(modifier, '-');
    await zoomIs(c, main, -1, 'decrease');
    await type(modifier, '=');
    await zoomIs(c, main, 0, 'increase');
    await type(modifier, '=');
    await zoomIs(c, main, 1, 'increase');
    await type(modifier, '0');
    await zoomIs(c, main, 0, 'reset');
    await c.execute(() => D.prf.keys({ ZMI: ['Ctrl+K'] }));
    await type(Key.Control, 'k');
    await zoomIs(c, main, 1, 'changed shortcut');
    t.pass();
  });
}

tauriTest('changing the font size keeps the place in Status Output', async (t) => {
  const c = t.context.app.client;
  const main = await c.getWindowHandle();
  const handle = await openStatus(c, 200);
  await hasSize(c, handle, 16);
  const place = () => c.execute(() => {
    const field = document.getElementById('status');
    const { top } = field.getBoundingClientRect();
    const first = [...field.children].findIndex((x) => x.getBoundingClientRect().bottom > top + 1);
    return { first, left: field.scrollHeight - field.clientHeight - field.scrollTop };
  });
  await c.waitUntil(async () => (await place()).first > 100, { timeout: TIMEOUT, timeoutMsg: 'the messages did not arrive' });
  t.true((await place()).left < 3);
  await setZoom(c, main, 6);
  await hasSize(c, handle, 24);
  t.true((await place()).left < 3, 'it stays at the end');
  await c.execute(() => { document.getElementById('status').children[50].scrollIntoView(); });
  t.is((await place()).first, 50);
  await setZoom(c, main, -2);
  await hasSize(c, handle, 14);
  t.is((await place()).first, 50);
});

tauriTest('changing the font size keeps the place in the Protocol Log', async (t) => {
  const c = t.context.app.client;
  const main = await c.getWindowHandle();
  const handle = await openLog(c);
  await hasSize(c, handle, 16);
  await c.execute(() => {
    window.protocolLog.add(Array.from({ length: 200 }, (_, i) => `${i} send ["Execute",{"text":"line ${i}"}]`));
  });
  // The height of a line as it is drawn. WebKitGTK rounds the computed line height down.
  await c.execute(() => {
    window.drawnLineHeight = (field) => {
      const { paddingTop, paddingBottom } = getComputedStyle(field);
      return (field.scrollHeight - parseFloat(paddingTop) - parseFloat(paddingBottom))
        / field.value.split('\n').length;
    };
  });
  // The line at the top, from the height of a line.
  const place = () => c.execute(() => {
    const field = document.querySelector('textarea[readonly]');
    const top = field.value.split('\n')[Math.round(field.scrollTop / window.drawnLineHeight(field))];
    return { top, left: field.scrollHeight - field.clientHeight - field.scrollTop };
  });
  t.true((await place()).left < 3);
  await setZoom(c, main, 6);
  await hasSize(c, handle, 24);
  t.true((await place()).left < 3, 'it stays at the end');
  await c.execute(() => {
    const field = document.querySelector('textarea[readonly]');
    const line = field.value.split('\n').findIndex((x) => x.includes('line 100'));
    field.scrollTop = line * window.drawnLineHeight(field);
  });
  await c.waitUntil(() => c.execute(() => !document.getElementById('log_auto_scroll').checked), { timeout: TIMEOUT });
  t.regex((await place()).top, /line 100/);
  await setZoom(c, main, -2);
  await hasSize(c, handle, 14);
  t.regex((await place()).top, /line 100/);
});
