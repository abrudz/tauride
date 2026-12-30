const test = require('ava');
const { tfw, drag } = require('./_utils');
const { target } = require('./_target');

// The desktop app shows About in a window of its own.
const zfTest = target === 'zf' ? test : test.skip;

tfw.init({ src: 'se', interpreter: true });

const resizeWindow = (c, width, height) => c.page.setViewportSize({ width, height });

const read = (c) => c.execute(() => {
  const box = (e) => {
    const {
      left, top, right, bottom,
    } = e.getBoundingClientRect();
    return {
      left, top, right, bottom, width: right - left, height: bottom - top,
    };
  };
  const logo = getComputedStyle(I.abt_logo, '::before');
  return {
    dialog: box(I.abt),
    text: box(I.abt_ta),
    contact: box(I.abt_contact),
    find: box(I.abt.querySelector('.diagnostic_find')),
    buttons: [...I.abt.querySelectorAll('.dlg_btns button')].map(box),
    logo: { left: parseFloat(logo.marginLeft), width: parseFloat(logo.width) },
  };
});

const openAbout = async (c) => {
  await c.execute(() => { D.commands.ABT(); });
  await c.waitUntil(() => c.execute(() => !I.abt.hidden), { timeout: 10000, timeoutMsg: 'About did not open' });
  return read(c);
};

const near = (t, x, y, message) => t.true(Math.abs(x - y) <= 1.5, `${message}: ${x} and ${y}`);

const inside = (t, inner, outer, message) => t.true(
  inner.left >= outer.left - 0.5 && inner.top >= outer.top - 0.5
    && inner.right <= outer.right + 0.5 && inner.bottom <= outer.bottom + 0.5,
  `${message}: ${JSON.stringify(inner)} in ${JSON.stringify(outer)}`,
);

zfTest('About fits in a small browser window, with its parts in their places', async (t) => {
  const c = t.context.app.client;
  for (const [width, height] of [[640, 350], [470, 310], [340, 300]]) {
    await resizeWindow(c, width, height);
    const {
      dialog, text, contact, buttons, logo,
    } = await openAbout(c);
    inside(t, dialog, {
      left: 0, top: 0, right: width, bottom: height,
    }, 'the dialog');
    [text, contact, ...buttons].forEach((x) => inside(t, x, dialog, 'a part'));
    t.true(text.height > 50, `the text is ${text.height}px high`);
    t.true(contact.bottom <= text.top + 1, 'the contact details are above the text');
    buttons.forEach((x) => t.true(x.top >= text.bottom, 'the buttons are below the text'));
    near(t, contact.right, dialog.right, 'the contact details are at the right');
    const left = Math.min(...buttons.map((x) => x.left));
    const right = Math.max(...buttons.map((x) => x.right));
    near(t, left - dialog.left, dialog.right - right, 'the buttons are centred');
    t.is(logo.left, 16);
    t.true(dialog.left + 16 + logo.width <= contact.left + 0.5, 'the logo does not reach the contact details');
    if (width >= 600) t.is(logo.width, 263);
    if (width < 400) t.true(logo.width > 50 && logo.width < 200, `the logo is ${logo.width}px wide`);
    await c.execute(() => I.abt_close.click());
  }
});

zfTest('dragging an edge or a corner of About resizes it, within limits', async (t) => {
  const c = t.context.app.client;
  await resizeWindow(c, 1200, 800);
  const { dialog: a } = await openAbout(c);
  t.deepEqual([a.width, a.height], [600, 450]);

  await drag(c, { x: a.right, y: a.top + 200 }, { x: a.right + 100, y: a.top + 200 });
  const { dialog: b, text } = await read(c);
  near(t, b.width, 700, 'wider');
  near(t, b.left, a.left, 'the left edge stays');
  t.is(b.height, 450);
  t.true(text.width > 680);

  await drag(c, { x: b.left, y: b.top }, { x: b.left - 50, y: b.top - 60 });
  const { dialog: d } = await read(c);
  near(t, d.width, 750, 'wider');
  near(t, d.height, 510, 'higher');
  near(t, d.right, b.right, 'the right edge stays');
  near(t, d.bottom, b.bottom, 'the bottom edge stays');

  await drag(c, { x: d.right - 3, y: d.bottom - 3 }, { x: d.left + 20, y: d.top + 20 });
  const { dialog: least } = await read(c);
  t.deepEqual([least.width, least.height], [470, 310]);

  await drag(c, { x: least.right - 3, y: least.bottom - 3 }, { x: 1199, y: 799 });
  await drag(c, { x: d.left, y: d.top }, { x: 0, y: 0 });
  inside(t, (await read(c)).dialog, {
    left: 0, top: 0, right: 1200, bottom: 800,
  }, 'the dialog');
});

zfTest('About keeps its size when it is opened again, and stays within a window that shrinks', async (t) => {
  const c = t.context.app.client;
  await resizeWindow(c, 1200, 800);
  const { dialog: a } = await openAbout(c);
  await drag(c, { x: a.right - 3, y: a.bottom - 3 }, { x: a.right + 97, y: a.bottom + 47 });
  await c.execute(() => I.abt_close.click());
  const { dialog: b } = await openAbout(c);
  near(t, b.width, 700, 'width');
  near(t, b.height, 500, 'height');

  await resizeWindow(c, 500, 350);
  await c.waitUntil(async () => (await read(c)).dialog.left === 0, { timeout: 5000, timeoutMsg: 'the dialog did not move' });
  inside(t, (await read(c)).dialog, {
    left: 0, top: 0, right: 500, bottom: 350,
  }, 'the dialog');
  await resizeWindow(c, 1200, 800);
  await c.waitUntil(async () => (await read(c)).dialog.width === b.width, { timeout: 5000, timeoutMsg: 'the dialog did not grow back' });
  t.pass();
});

zfTest('Find in a small About is between the text and the buttons', async (t) => {
  const c = t.context.app.client;
  await resizeWindow(c, 340, 300);
  await openAbout(c);
  await c.execute(() => I.abt.querySelector('[data-diagnostic=find]').click());
  const { text, find, buttons } = await read(c);
  inside(t, find, {
    left: 0, top: 0, right: 340, bottom: 300,
  }, 'the Find bar');
  t.true(find.height > 20 && find.top >= text.bottom, 'the Find bar is below the text');
  buttons.forEach((x) => t.true(x.top >= find.bottom - 0.5, 'the buttons are below the Find bar'));
  t.true(text.height > 20, `the text is ${text.height}px high`);
});
