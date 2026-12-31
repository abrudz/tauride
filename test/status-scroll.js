const test = require('ava');
const { tfw, click } = require('./_utils');

tfw.init({ src: 'se', interpreter: true });

const timeout = 10000;
const frame = (c) => c.execute(() => new Promise((resolve) => {
  requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
}));
// The width of the status bar stands in for that of the window.
const setWidth = async (c, width) => {
  await c.execute((w) => {
    I.sb.style.right = 'auto';
    I.sb.style.width = `${w}px`;
  }, width);
  await frame(c);
};
// The scroll buttons that show, and the fields in view, in whole or in part, between them.
const state = (c) => c.execute(() => {
  const view = I.sb_right.getBoundingClientRect();
  const [left, right] = [I.sb_scroll_left, I.sb_scroll_right].map((e) => e.offsetWidth > 0);
  const from = left ? I.sb_scroll_left.getBoundingClientRect().right : view.left;
  const to = right ? I.sb_scroll_right.getBoundingClientRect().left : view.right;
  const inView = [...I.sb_right.children].filter((e) => {
    const r = e.getBoundingClientRect();
    return r.width && r.right > from + 2 && r.left < to - 2;
  }).map((e) => e.id);
  return {
    left, right, first: inView[0], last: inView[inView.length - 1], at: I.sb_right.scrollLeft,
  };
});
const buttons = async (c) => { const { left, right } = await state(c); return { left, right }; };
const shows = (c, left, right) => c.waitUntil(async () => {
  const now = await buttons(c);
  return now.left === left && now.right === right;
}, { timeout, timeoutMsg: `not the buttons: left ${left}, right ${right}` });
const start = async (t) => {
  const c = t.context.app.client;
  await c.waitUntil(() => c.execute(() => D.ide.promptType === 1 && !I.sb_ml.hidden), { timeout });
  await c.execute(() => { D.prf.sbar(1); D.prf.showCCGC(1); });
  // The fields get wider when the interpreter has sent their values.
  await c.waitUntil(() => c.execute(() => [I.sb_gc, I.sb_ml].every((e) => /\d/.test(e.textContent))), { timeout });
  await frame(c);
  return c;
};

test('status fields that do not fit have a button at each end that they can scroll towards', async (t) => {
  const c = await start(t);
  await setWidth(c, 1500);
  t.deepEqual(await buttons(c), { left: false, right: false });
  await setWidth(c, 300);
  await shows(c, true, false);
  await c.execute(() => { I.sb_right.scrollLeft -= 40; });
  await shows(c, true, true);
  await c.execute(() => { I.sb_right.scrollLeft = 0; });
  await shows(c, false, true);
  await setWidth(c, 1500);
  await shows(c, false, false);
  t.pass();
});

test('a scroll button brings the status field at its end to the other end', async (t) => {
  const c = await start(t);
  await setWidth(c, 300);
  await shows(c, true, false);
  await c.execute(() => D.ide.wins[0].me.focus());
  const scroll = async (button) => {
    const before = await state(c);
    await click(c, await c.$(button));
    await c.waitUntil(
      async () => (await state(c)).at !== before.at
        && c.execute(() => !$(I.sb_right).is(':animated')),
      { timeout, timeoutMsg: `${button} did not scroll the fields` },
    );
    await frame(c);
    return state(c);
  };
  let now = await state(c);
  t.is(now.last, 'sb_cp');
  for (let i = 0; now.left && i < 9; i += 1) {
    const { first } = now;
    now = await scroll('#sb_scroll_left');
    if (now.left) t.is(now.last, first);
  }
  t.is(now.first, 'sb_gc');
  for (let i = 0; now.right && i < 9; i += 1) {
    const { last } = now;
    now = await scroll('#sb_scroll_right');
    if (now.right) t.is(now.first, last);
  }
  t.is(now.last, 'sb_cp');
  t.true(await c.execute(() => D.ide.wins[0].hasFocus()));
});

test('the mouse wheel scrolls the status fields', async (t) => {
  const c = await start(t);
  await setWidth(c, 300);
  await shows(c, true, false);
  const wheel = (by) => c.execute((d) => I.sb_ml
    .dispatchEvent(new WheelEvent('wheel', { ...d, bubbles: true, cancelable: true })), by);
  const { at } = await state(c);
  await wheel({ deltaY: -30 });
  t.true(Math.abs((await state(c)).at - (at - 30)) <= 1);
  await wheel({ deltaX: 20 });
  t.true(Math.abs((await state(c)).at - (at - 10)) <= 1);
});

test('the cursor position stays in view as the bar gets narrower, until the fields are scrolled', async (t) => {
  const c = await start(t);
  await setWidth(c, 1500);
  for (const width of [450, 350, 250]) {
    await setWidth(c, width);
    await shows(c, true, false);
    t.is((await state(c)).last, 'sb_cp');
  }
  await c.execute(() => { I.sb_right.scrollLeft = 0; });
  await shows(c, false, true);
  await setWidth(c, 300);
  await c.execute(() => D.ide.setCursorPosition({ lineNumber: 1, column: 1 }, 123456));
  await frame(c);
  await shows(c, false, true);
  t.is((await state(c)).at, 0);
});

test('the cursor position stays in view when a field gets wider as the bar gets narrower', async (t) => {
  const c = await start(t);
  await c.execute(() => new Promise((done) => {
    const step = (width) => {
      I.sb.style.right = 'auto';
      I.sb.style.width = `${width}px`;
      // After the bar has been laid out for its width, and before the next frame.
      requestAnimationFrame(() => setTimeout(() => {
        I.sb_sis.textContent = `⎕SI:${'9'.repeat((450 - width) / 10)}`;
        requestAnimationFrame(() => (width > 250 ? step(width - 20) : done()));
      }));
    };
    step(450);
  }));
  await frame(c);
  const { last, right } = await state(c);
  t.deepEqual({ last, right }, { last: 'sb_cp', right: false });
});
