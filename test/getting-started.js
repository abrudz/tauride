const test = require('ava');
const { Key } = require('webdriverio');
const {
  sessionLastLines, tfw, keys, click, clickAt,
} = require('./_utils');

// The Getting Started pane in the running app. The harness's own profile turns the pane off;
// these tests start with a profile that has never stored the preference, except the one whose
// title says it is off.
tfw.init((t) => ({
  src: 'se',
  interpreter: true,
  prefs: { sqp: '0', ...(/preference off/.test(t.title) ? { gettingStarted: '0' } : {}) },
}));

const TIMEOUT = 10000;
const EDGE = 5; // px, as in test/_layout.js

// The rectangles of the open panes by component name, 'win' ones by their window id.
const panes = (c) => c.execute(() => {
  const out = {};
  D.ide.gl.root.getItemsByType('component').forEach((item) => {
    const r = item.container.getElement()[0].getBoundingClientRect();
    const id = item.componentName === 'win' ? item.config.componentState.id : item.componentName;
    out[+id === 0 ? 'session' : id] = {
      left: r.left, right: r.right, width: r.width, height: r.height,
    };
  });
  return out;
});

const opened = (c) => c.waitUntil(
  async () => { const p = await panes(c); return !!p.gst && p.gst.width > 0; },
  { timeout: TIMEOUT, timeoutMsg: 'the Getting Started pane did not open' },
);

const closed = (c) => c.waitUntil(
  async () => !(await panes(c)).gst,
  { timeout: TIMEOUT, timeoutMsg: 'the Getting Started pane did not close' },
);

const sessionFocused = (c) => c.execute(() => D.ide.wins[0].dom.contains(document.activeElement));

// Scrolls the pane's button with the given text into view and clicks it.
const clickExpression = async (c, text) => {
  const at = await c.execute((label) => {
    const b = [...document.querySelectorAll('#gst button')].find((x) => x.textContent === label);
    if (!b) return null;
    b.scrollIntoView({ block: 'center' });
    const r = b.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, text);
  if (!at) throw new Error(`the pane has no expression ${text}`);
  await clickAt(c, at.x, at.y);
};

// Clicks a control in the header of the pane's stack.
const clickHeader = async (c, selector) => {
  const at = await c.execute((sel) => {
    const r = I.gst.closest('.lm_stack').querySelector(sel).getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, selector);
  await click(c, at);
};

const lastLines = async (c, expected) => {
  let lines;
  await c.waitUntil(async () => {
    lines = await c.execute(sessionLastLines, expected.length);
    return JSON.stringify(lines) === JSON.stringify(expected);
  }, { timeout: TIMEOUT, timeoutMsg: `the Session does not end with ${JSON.stringify(expected)}` })
    .catch((error) => { throw new Error(`${error.message}, but with ${JSON.stringify(lines)}`); });
};

test('a new profile opens the pane left of the Session, which keeps the focus', async (t) => {
  const c = t.context.app.client;
  await opened(c);
  const { gst, session } = await panes(c);
  t.true(gst.left <= EDGE, `the pane starts at ${gst.left}`);
  t.true(gst.right <= session.left + 1, `the pane ends at ${gst.right}, the Session starts at ${session.left}`);
  t.true(session.width >= 100, `the Session is ${session.width} wide`);
  t.true(await sessionFocused(c));
});

test('a clicked expression waits on the input line and Enter runs it', async (t) => {
  const c = t.context.app.client;
  await opened(c);
  await clickExpression(c, '4 2 3 + 8 5 7');
  await lastLines(c, ['      4 2 3 + 8 5 7']);
  t.true(await sessionFocused(c));
  await keys(c, Key.Enter);
  await lastLines(c, ['      4 2 3 + 8 5 7', '12 7 10', '      ']);
});

test('the link step offers a folder in the home directory of the interpreter', async (t) => {
  const c = t.context.app.client;
  await opened(c);
  const label = await c.execute(() => [...document.querySelectorAll('#gst button')]
    .map((b) => b.textContent).find((x) => /LINK\.Create/.test(x)));
  await clickExpression(c, label);
  let line;
  await c.waitUntil(async () => {
    [line] = await c.execute(sessionLastLines, 1);
    return /LINK\.Create/.test(line);
  }, { timeout: TIMEOUT, timeoutMsg: 'the link command was not inserted' });
  t.regex(line, /^ {6}\]LINK\.Create # "?.+[\\/]\d{8}\.\d{6}"?$/);
});

test('with the preference off the pane stays closed until it is asked for', async (t) => {
  const c = t.context.app.client;
  // The panels open 500 ms after the Session window is made.
  await new Promise((resolve) => { setTimeout(resolve, 1500); });
  t.falsy((await panes(c)).gst);
  await c.execute(() => D.commands.GST());
  await opened(c);
  t.true(await c.execute(() => I.gst_hide.checked));
});

test('closing the tab keeps the preference, and the command opens the pane again', async (t) => {
  const c = t.context.app.client;
  await opened(c);
  await clickHeader(c, '.lm_close_tab');
  await closed(c);
  t.is(await c.execute(() => D.prf.gettingStarted()), 1);
  await c.execute(() => D.commands.GST());
  await opened(c);
  // The reopened pane still works.
  await clickExpression(c, '2 + 2');
  await lastLines(c, ['      2 + 2']);
});

test('an editor opens right of the Session and the pane keeps its width', async (t) => {
  const c = t.context.app.client;
  await opened(c);
  const before = (await panes(c)).gst.width;
  await c.execute(() => D.ide.exec(["      ⎕ED'Foo'"], 0));
  let token;
  await c.waitUntil(async () => {
    token = Object.keys(await panes(c)).find((k) => k !== 'gst' && k !== 'session');
    return !!token;
  }, { timeout: TIMEOUT, timeoutMsg: 'the editor did not open' });
  const after = await panes(c);
  t.true(Math.abs(after.gst.width - before) <= 2, `the pane was ${before} wide and is ${after.gst.width}`);
  t.true(after.gst.right <= after.session.left + 1);
  t.true(after.session.right <= after[token].left + 1);
});

test('closing the maximised pane gives the Session the whole window', async (t) => {
  const c = t.context.app.client;
  await opened(c);
  await clickHeader(c, '.lm_maximise');
  await c.waitUntil(
    () => c.execute(() => !!D.ide.gl._maximisedItem),
    { timeout: TIMEOUT, timeoutMsg: 'the pane was not maximised' },
  );
  await clickHeader(c, '.lm_close_tab');
  await closed(c);
  t.false(await c.execute(() => !!D.ide.gl._maximisedItem));
  const { session } = await panes(c);
  const { width, height } = await c.execute(() => ({
    width: I.ide.clientWidth, height: I.ide.clientHeight,
  }));
  t.true(Math.abs(session.width - width) <= EDGE, `the Session is ${session.width} of ${width} px wide`);
  t.true(session.height > height - 40, `the Session is ${session.height} of ${height} px high`);
});
