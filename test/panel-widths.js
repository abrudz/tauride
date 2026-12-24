const test = require('ava');
const { tfw, click, drag } = require('./_utils');

tfw.init({ src: 'se', interpreter: true });

const HEIGHT = 700;
const WAIT = { timeout: 10000, interval: 50 };

// Widths of the panes in the main layout, by name, of the space they share, and of the layout.
const widths = (c) => c.execute(() => {
  const width = (e) => Math.round(e.getBoundingClientRect().width);
  const panes = { all: width(D.ide.dom), layout: width(D.ide.gl.root.element[0]) };
  D.ide.gl.root.getItemsByType('component').forEach((x) => {
    const w = x.componentName === 'win' && D.ide.wins[x.config.componentState.id];
    const name = w ? w.name || 'session' : x.componentName;
    panes[name] = width(x.container.getElement()[0]);
  });
  return panes;
});
const near = (a, b, by = 3) => Math.abs(a - b) <= by;

// The layout follows the window after a delay, and only once the resize event has come, which can
// be after the window has its new width. It has settled when it fills its space and two readings
// agree. With display scaling, widths can differ by a pixel.
const settled = async (c) => {
  let last = '';
  let now;
  await c.waitUntil(async () => {
    now = await widths(c);
    const text = JSON.stringify(now);
    const same = text === last && near(now.layout, now.all, 1);
    last = text;
    return same;
  }, { ...WAIT, interval: 200, timeoutMsg: 'the layout did not settle' });
  return now;
};
const resize = async (c, width) => {
  if (c.zf) await c.page.setViewportSize({ width, height: HEIGHT });
  else await c.setWindowRect(null, null, width, HEIGHT);
  await c.waitUntil(() => c.execute((w) => Math.abs(window.innerWidth - w) <= 20, width), WAIT);
  return settled(c);
};
const show = async (c, ...names) => {
  await c.execute((ns) => { ns.forEach((n) => D.prf[n](1)); }, names);
  await c.waitUntil(() => c.execute(
    (ns) => ns.every((n) => D.ide.gl.root.getComponentsByName(n).length),
    names,
  ), WAIT);
  return settled(c);
};
const edit = async (c, name) => {
  await c.execute((n) => D.ide.exec([`      )ED ${n}`], 0), name);
  await c.waitUntil(() => c.execute(
    (n) => Object.values(D.ide.wins).some((w) => w.name === n),
    name,
  ), WAIT);
  return settled(c);
};
// Moves the splitter at one side of a pane.
const split = async (c, name, side, by) => {
  const from = await c.execute((n, s) => {
    const stack = n === 'session' ? D.ide.wins[0].container.parent.parent
      : D.ide.gl.root.getComponentsByName(n)[0].container.parent.parent;
    const r = stack.element[0].getBoundingClientRect();
    return { x: s === 'left' ? r.left - 3 : r.right + 3, y: r.top + r.height / 2 };
  }, name, side);
  const before = JSON.stringify(await widths(c));
  await drag(c, from, { x: from.x + by, y: from.y }, { steps: 20 });
  await c.waitUntil(async () => JSON.stringify(await widths(c)) !== before, { ...WAIT, timeoutMsg: 'the splitter did not move' });
  return settled(c);
};
const keeps = (t, now, wanted, when) => Object.keys(wanted).forEach((k) => {
  t.true(near(now[k], wanted[k]), `${k} is ${now[k]} px, not ${wanted[k]}, ${when}`);
});

test.beforeEach(async (t) => {
  const c = t.context.app.client;
  await c.execute(() => { D.prf.floating(0); D.prf.wse(0); D.prf.dbg(0); });
  await resize(c, 1000);
});

test('side panels keep their widths when the window is widened and narrowed', async (t) => {
  const c = t.context.app.client;
  await show(c, 'wse', 'dbg');
  const panels = { wse: 200, dbg: 300 };
  keeps(t, await widths(c), panels, 'when it opens');
  const wide = await resize(c, 1500);
  keeps(t, wide, panels, 'in the wider window');
  t.true(near(wide.session, wide.all - 500, 20), `the session has the rest: ${wide.session} of ${wide.all}`);
  keeps(t, await resize(c, 800), panels, 'in the narrower window');
});

test('Getting Started keeps its width when the window is widened', async (t) => {
  const c = t.context.app.client;
  await c.execute(() => D.ide.showGettingStarted());
  const { gst } = await settled(c);
  t.true(near(gst, 360), `it opens ${gst} px wide`);
  keeps(t, await resize(c, 1500), { gst }, 'in the wider window');
});

test('a width set with the splitter is kept when the window is resized', async (t) => {
  const c = t.context.app.client;
  await show(c, 'wse', 'dbg');
  const { dbg } = await split(c, 'dbg', 'left', -100);
  t.true(near(dbg, 400, 10), `Debug is ${dbg} px wide`);
  keeps(t, await resize(c, 1500), { wse: 200, dbg }, 'in the wider window');
  keeps(t, await resize(c, 900), { wse: 200, dbg }, 'in the narrower window');
  await edit(c, 'Aaa');
  keeps(t, await widths(c), { wse: 200, dbg }, 'when an editor opens');
});

test('panels that do not fit leave room for the session, and get their widths back', async (t) => {
  const c = t.context.app.client;
  await show(c, 'wse', 'dbg');
  const narrow = await resize(c, 480);
  t.true(narrow.session >= 97, `the session is ${narrow.session} px wide`);
  t.true(narrow.wse > 100 && narrow.dbg > narrow.wse, `the panels share the rest: ${JSON.stringify(narrow)}`);
  keeps(t, await resize(c, 1000), { wse: 200, dbg: 300 }, 'when there is room again');
});

test('a panel opened in a narrow window gets its own width in a wide one', async (t) => {
  const c = t.context.app.client;
  await resize(c, 360);
  const narrow = await show(c, 'dbg');
  t.true(narrow.session >= 97, `the session is ${narrow.session} px wide`);
  keeps(t, await resize(c, 1200), { dbg: 300 }, 'in the wide window');
});

test('the session and an editor share the rest in the proportion set with their splitter', async (t) => {
  const c = t.context.app.client;
  await show(c, 'wse', 'dbg');
  const equal = await edit(c, 'Aaa');
  t.true(near(equal.session, equal.Aaa, 5), `they are equal at first: ${JSON.stringify(equal)}`);
  const before = await split(c, 'session', 'right', 80);
  const share = ({ session, Aaa }) => session / (session + Aaa);
  t.true(share(before) > 0.55, `the session has the greater part: ${share(before)}`);
  const wide = await resize(c, 1500);
  keeps(t, wide, { wse: 200, dbg: 300 }, 'in the wider window');
  t.true(near(share(wide), share(before), 0.02), `the share is ${share(wide)}, not ${share(before)}`);
});

test('panels keep their widths when the window is resized while a pane is maximised', async (t) => {
  const c = t.context.app.client;
  await show(c, 'wse', 'dbg');
  await edit(c, 'Aaa');
  const maximise = async () => {
    await click(c, await c.execute(() => {
      const [w] = Object.values(D.ide.wins).filter((x) => x.name === 'Aaa');
      const r = w.container.parent.parent.element[0].querySelector('.lm_maximise').getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }));
    return settled(c);
  };
  const maximised = await maximise();
  t.true(near(maximised.Aaa, maximised.all, 10), 'the editor is maximised');
  const wide = await resize(c, 1500);
  t.true(near(wide.Aaa, wide.all, 10), 'the editor fills the wider window');
  keeps(t, await maximise(), { wse: 200, dbg: 300 }, 'when the editor is restored');
});

test('a panel below the session is as wide as the session', async (t) => {
  const c = t.context.app.client;
  await show(c, 'wse', 'dbg');
  const [from, to] = await c.execute(() => {
    const tab = [...document.querySelectorAll('.lm_tab')]
      .find((x) => /Debug/.test(x.textContent)).getBoundingClientRect();
    const s = D.ide.wins[0].dom.getBoundingClientRect();
    return [
      { x: tab.left + 20, y: tab.top + tab.height / 2 },
      { x: s.left + s.width / 2, y: s.top + s.height * 0.9 },
    ];
  });
  await drag(c, from, to, { steps: 30 });
  const before = await settled(c);
  t.true(near(before.dbg, before.session, 5), `Debug is below the session: ${JSON.stringify(before)}`);
  const wide = await resize(c, 1500);
  keeps(t, wide, { wse: 200, dbg: wide.session }, 'in the wider window');
  t.true(wide.session > before.session + 400, `the session has the rest: ${JSON.stringify(wide)}`);
});
