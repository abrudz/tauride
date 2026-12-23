const test = require('ava');
const { Key } = require('webdriverio');
const {
  sessionLastLines, tfw, keys, click, clickAt, drag,
} = require('./_utils');

// The Getting Started pane in the running app. It is turned on for these tests, except for
// those whose title names a new or an existing profile: they start without the preference.
const profile = (title) => {
  if (/new profile/.test(title)) return null;
  return { sqp: '0', ...(/existing profile/.test(title) ? {} : { gettingStarted: '1' }) };
};
tfw.init((t) => ({ src: 'se', interpreter: true, prefs: profile(t.title) }));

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

// An expression can be clicked once the interpreter has sent its first prompt, which can come
// after the pane has opened.
const opened = (c) => c.waitUntil(
  async () => {
    const p = await panes(c);
    return !!p.gst && p.gst.width > 0 && c.execute(() => D.ide.canRunOutputCommand());
  },
  { timeout: TIMEOUT, timeoutMsg: 'the Getting Started pane did not open at a prompt' },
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

test('Undo after a click brings back the line the expression replaced', async (t) => {
  const c = t.context.app.client;
  await opened(c);
  await keys(c, 'my draft');
  await lastLines(c, ['      my draft']);
  await clickExpression(c, '2 + 2');
  await lastLines(c, ['      2 + 2']);
  await c.execute(() => D.commands.UND(D.ide.wins[0].me));
  t.is(await c.execute(() => D.ide.wins[0].me.getModel().getLinesContent().pop()), '      my draft');
});

// Leaves the expression's own line edited and two lines on the input line, none of them run.
const draftLines = async (c) => {
  await keys(c, '10+1', Key.Enter);
  await lastLines(c, ['      10+1', '11', '      ']);
  await c.execute(() => {
    const { me } = D.ide.wins[0];
    const last = me.getModel().getLineCount();
    const at = (line) => new monaco.Range(line, 7, line, me.getModel().getLineMaxColumn(line));
    me.executeEdits('test', [
      { range: at(last - 2), text: '20+1' },
      { range: at(last), text: '30+1\n      40+1' },
    ]);
  });
  await lastLines(c, ['      20+1', '11', '      30+1', '      40+1']);
};

test('a clicked expression replaces all lines of a draft, so that Enter runs nothing else', async (t) => {
  const c = t.context.app.client;
  await opened(c);
  await draftLines(c);
  await clickExpression(c, '2 + 2');
  await lastLines(c, ['      10+1', '11', '      2 + 2']);
  await keys(c, Key.Enter);
  await lastLines(c, ['      10+1', '11', '      2 + 2', '4', '      ']);
  t.pass();
});

test('Undo after a click brings back all lines of a draft, and Enter runs them', async (t) => {
  const c = t.context.app.client;
  await opened(c);
  await draftLines(c);
  await clickExpression(c, '2 + 2');
  await lastLines(c, ['      2 + 2']);
  await c.execute(() => D.commands.UND(D.ide.wins[0].me));
  await lastLines(c, ['      20+1', '11', '      30+1', '      40+1']);
  await keys(c, Key.Enter);
  await lastLines(c, ['      10+1', '11', '      20+1', '21', '      30+1', '31', '      40+1', '41', '      ']);
  t.pass();
});

test('the link step offers a folder where the interpreter keeps the files of its user', async (t) => {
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
  t.regex(line, /^ {6}\]LINK\.Create # ("?)(\/|[A-Z]:\\|\\\\).+[\\/]firstDyalogProj\1$/);
});

test('in an existing profile the pane stays closed until it is asked for', async (t) => {
  const c = t.context.app.client;
  // The panels open 500 ms after the Session window is made.
  await new Promise((resolve) => { setTimeout(resolve, 1500); });
  t.falsy((await panes(c)).gst);
  await c.execute(() => D.commands.GST());
  await opened(c);
  t.true(await c.execute(() => I.gst_hide.checked));
});

test('the command closes the open pane and opens the closed one', async (t) => {
  const c = t.context.app.client;
  await opened(c);
  // The macOS menu is native and has no element in the page.
  const checked = () => c.execute(() => (D.mac && D.el ? null : [...document.querySelectorAll('.menu a.m-checked')]
    .some((a) => a.textContent.startsWith('Getting Started'))));
  t.not(await checked(), false);
  await c.execute(() => D.commands.GST());
  await closed(c);
  t.not(await checked(), true);
  await c.execute(() => D.commands.GST());
  await opened(c);
  t.not(await checked(), false);
  t.is(await c.execute(() => D.prf.gettingStarted()), 1);
});

test('the explanations stand beside the expressions only in a wide pane', async (t) => {
  const c = t.context.app.client;
  await opened(c);
  const layout = (width) => c.execute((w) => {
    D.ide.GSTwidth = w;
    const rows = [...document.querySelectorAll('#gst .gst_group > div')].map((row) => {
      const b = row.querySelector('button').getBoundingClientRect();
      const s = row.querySelector('span').getBoundingClientRect();
      return {
        beside: s.left >= b.right && s.top < b.bottom, below: s.top >= b.bottom, left: s.left,
      };
    });
    return {
      beside: rows.every((r) => r.beside),
      below: rows.every((r) => r.below),
      columns: new Set(rows.map((r) => Math.round(r.left))).size,
    };
  }, width);
  t.deepEqual(await layout(360), { beside: false, below: true, columns: 1 });
  t.deepEqual(await layout(620), { beside: true, below: false, columns: 1 });
  t.deepEqual(await layout(360), { beside: false, below: true, columns: 1 });
});

test('the pane says where the Session is as it is moved, maximised and restored', async (t) => {
  const c = t.context.app.client;
  await opened(c);
  const says = async (where) => {
    let text;
    await c.waitUntil(async () => {
      text = await c.execute(() => document.querySelectorAll('#gst > p')[1].textContent);
      return text.startsWith(`The Session, ${where}, is where`);
    }, { timeout: TIMEOUT, timeoutMsg: `the pane does not say ${where}` })
      .catch((error) => { throw new Error(`${error.message}: ${text}`); });
  };
  await says('to the right');
  await clickHeader(c, '.lm_maximise');
  await says('the big blank text area');
  await clickHeader(c, '.lm_maximise');
  await says('to the right');
  // Drags the tab of the pane to a point of the Session, given as fractions of its size.
  const dock = async (x, y) => {
    const [from, to] = await c.execute((fx, fy) => {
      const tab = I.gst.closest('.lm_stack').querySelector('.lm_tab .lm_title').getBoundingClientRect();
      const se = D.ide.wins[0].dom.getBoundingClientRect();
      return [
        { x: tab.x + tab.width / 2, y: tab.y + tab.height / 2 },
        { x: se.x + se.width * fx, y: se.y + se.height * fy },
      ];
    }, x, y);
    await drag(c, from, to, { steps: 30 });
  };
  await dock(0.95, 0.5);
  await says('to the left');
  await dock(0.5, 0.95);
  await says('above');
  const { gst, session } = await panes(c);
  t.true(session.left === gst.left && session.height > 0 && gst.height > 0);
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
