// npm run test:unit
// The Getting Started pane: src/gst.js over the pane's real markup in index.html, the
// command that shows it (src/km.js, src/ipc.js, the default menu) and the docking code in
// src/ide.js. The DOM is a stand-in over cheerio; test/getting-started.js covers the pane
// in the running app.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
// eslint-disable-next-line import/no-extraneous-dependencies -- cheerio is a dev dependency
const cheerio = require('cheerio');
const { loadFrontend, root } = require('./support/frontend');
const { createJQuery } = require('./support/dom');
// eslint-disable-next-line import/no-dynamic-require -- the root comes from the environment
const ideCore = require(path.join(root, 'src/ide_core.js'));

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));
const tick = () => new Promise((resolve) => { setImmediate(resolve); });

const FALLBACK = 'matrix←2 3⍴⍳6';
const ARRAY_NOTATION = 'matrix←[1 2 3 ⋄ 4 5 6]';
const PLACEHOLDER = '      ]LINK.Create # /path/to/folder';

// The elements of index.html, one object per node, with the part of the DOM the pane uses.
function page() {
  const doc = cheerio.load(read('index.html'));
  const elements = new Map();
  const wrap = (node) => {
    if (!node) return null;
    if (!elements.has(node)) {
      const $node = doc(node);
      elements.set(node, {
        node,
        id: $node.attr('id'),
        hidden: $node.attr('hidden') !== undefined,
        checked: false,
        href: $node.attr('href'),
        get textContent() { return $node.text(); },
        set textContent(text) { $node.text(text); },
        getAttribute: (name) => $node.attr(name) ?? null,
        matches: (selector) => $node.is(selector),
        closest: (selector) => wrap($node.closest(selector)[0]),
      });
    }
    return elements.get(node);
  };
  const all = (selector) => doc(selector).toArray().map(wrap);
  const I = {};
  all('[id]').forEach((e) => { I[e.id] = e; });
  // Runs the onclick handlers from the element up, as a click bubbles. Returns whether the
  // browser's default action was prevented.
  const click = (element) => {
    assert.ok(element, 'the clicked element exists');
    let prevented = false;
    const event = { target: element, preventDefault() { prevented = true; } };
    for (let { node } = element; node; node = node.parent) {
      const current = elements.get(node);
      if (current && current.onclick && current.onclick(event) === false) prevented = true;
    }
    return prevented;
  };
  return { I, all, click };
}

// silex: the silent execute, a function of the expression, or null where there is none.
function setup({ silex = null, version, prefs = {} } = {}) {
  const dom = page();
  const { I, all } = dom;
  const inserted = []; const executed = []; const warnings = []; const queries = [];
  const frontend = loadFrontend({
    files: ['src/prf_core.js', 'src/prf.js'],
    extra: { I, toastr: { warning: (...args) => warnings.push(args) } },
  });
  const { D, context, store } = frontend;
  Object.assign(store, prefs);
  const ide = {
    ready: true,
    focused: 0,
    canRunOutputCommand: () => ide.ready,
    exec: (...args) => executed.push(args),
    wins: {
      0: {
        loadLine: (text) => inserted.push(text),
        focus: () => { ide.focused += 1; },
        exec: (...args) => executed.push(args),
      },
    },
    updTitle() {},
    updateInputState() {},
    updPW() {},
  };
  D.ide = ide;
  D.send = (...args) => executed.push(args);
  D.InitHelp = () => {};
  D.silex = silex && ((expr) => { queries.push(expr); return silex(expr); });
  const identify = (v) => ideCore.sessionHandlers({
    ide, D, eachWin() {}, monaco: {}, setTimeout() {}, clearTimeout() {},
  }).Identify({ version: v, arch: 'Unicode/64', apiVersion: 0 });
  if (version) identify(version);
  vm.runInContext(read('src/gst.js'), context, { filename: 'src/gst.js' });
  const open = () => { ide.gst = new D.GST(); return ide.gst; };
  const expression = (text) => all('#gst button').find((b) => b.textContent === text);
  return {
    ...frontend, ...dom, ide, open, identify, expression, inserted, executed, warnings, queries,
  };
}

test('the pane is hidden in the page until it is opened', () => {
  const s = setup();
  assert.ok(s.I.gst, 'the page has the pane');
  assert.equal(!!s.I.gst.hidden, true);
  s.open();
  assert.equal(!!s.I.gst.hidden, false);
  assert.equal(s.ide.gst.dom, s.I.gst);
});

test('the pane offers the expressions of the TryAPL introduction', () => {
  const s = setup(); s.open();
  [
    '2 + 2', '4 2 3 + 8 5 7',
    '⍳10', '+/⍳100000', '×/⍳10',
    'Avg←{(+⌿⍵)÷≢⍵}', 'Avg 1 6 3 4',
    'throws←?10000⍴6', '+/1=throws', '+/(⍳6)∘.=throws',
    "'Hello, World!'", "{⍺,≢⍵}⌸'Mississippi'",
  ].forEach((text) => assert.ok(s.expression(text), text));
});

test('a clicked expression goes on the input line and is not executed', () => {
  const s = setup(); s.open();
  s.click(s.expression('2 + 2'));
  assert.deepEqual(s.inserted, ['      2 + 2']);
  assert.equal(s.ide.focused, 1, 'the Session has the focus, ready for Enter');
  assert.deepEqual(s.executed, []);
  assert.deepEqual(s.warnings, []);
});

test('every expression button inserts the text it shows', async () => {
  const s = setup(); s.open();
  const buttons = s.all('#gst button').filter((b) => !/LINK\.Create/.test(b.textContent));
  assert.ok(buttons.length > 12);
  buttons.forEach((b) => s.click(b));
  assert.deepEqual(s.inserted, buttons.map((b) => `      ${b.textContent}`));
});

test('a click on the text between the expressions inserts nothing', () => {
  const s = setup(); s.open();
  s.click(s.I.gst);
  s.click(s.all('#gst p')[0]);
  assert.deepEqual(s.inserted, []);
  assert.deepEqual(s.warnings, []);
});

test('an expression clicked while the Session is not at its prompt is not inserted', () => {
  const s = setup(); s.open();
  s.ide.ready = false;
  s.click(s.expression('2 + 2'));
  assert.deepEqual(s.inserted, []);
  assert.equal(s.ide.focused, 0);
  assert.equal(s.warnings.length, 1);
  assert.match(s.warnings[0][0], /not at its prompt/);
});

const linkButton = (s) => s.all('#gst button').find((b) => /LINK\.Create/.test(b.textContent));

test('the link step names a new folder in the home directory of the interpreter', async () => {
  const s = setup({ silex: async () => '/home/ann' }); s.open();
  s.click(linkButton(s));
  await tick();
  assert.equal(s.queries.length, 1);
  assert.match(s.queries[0], /'HOME'.*'USERPROFILE'/);
  assert.equal(s.inserted.length, 1);
  assert.match(s.inserted[0], /^ {6}\]LINK\.Create # \/home\/ann\/\d{8}\.\d{6}$/);
  assert.equal(s.ide.focused, 1);
  assert.deepEqual(s.executed, []);
});

test('the link step quotes a folder with a space and keeps the separator of its home', async () => {
  const link = async (home) => {
    const s = setup({ silex: async () => home }); s.open();
    s.click(linkButton(s));
    await tick();
    return s.inserted[0];
  };
  assert.match(await link('/home/ann lee'), /^ {6}\]LINK\.Create # "\/home\/ann lee\/\d{8}\.\d{6}"$/);
  assert.match(await link('C:\\Users\\Ann Lee'), /^ {6}\]LINK\.Create # "C:\\Users\\Ann Lee\\\d{8}\.\d{6}"$/);
  assert.match(await link('C:\\Users\\ann'), /^ {6}\]LINK\.Create # C:\\Users\\ann\\\d{8}\.\d{6}$/);
  assert.match(await link('/'), /^ {6}\]LINK\.Create # \/\d{8}\.\d{6}$/, 'no doubled separator');
});

test('the link step offers a path to edit when the home directory is not known', async () => {
  const link = async (silex) => {
    const s = setup({ silex }); s.open();
    s.click(linkButton(s));
    await tick();
    assert.deepEqual(s.warnings, []);
    return s.inserted;
  };
  assert.deepEqual(await link(null), [PLACEHOLDER], 'no silent execute');
  assert.deepEqual(await link(async () => { throw new Error('silex: needs 18.0'); }), [PLACEHOLDER], 'the query fails');
  assert.deepEqual(await link(async () => ''), [PLACEHOLDER], 'neither variable is set');
  assert.deepEqual(await link(async () => undefined), [PLACEHOLDER], 'no result');
});

test('the link step asks nothing away from the prompt, and inserts nothing if the prompt has gone', async () => {
  const busy = setup({ silex: async () => '/home/ann' }); busy.open();
  busy.ide.ready = false;
  busy.click(linkButton(busy));
  await tick();
  assert.deepEqual(busy.queries, []);
  assert.deepEqual(busy.inserted, []);
  assert.equal(busy.warnings.length, 1);

  let reply;
  const late = setup({ silex: () => new Promise((resolve) => { reply = resolve; }) }); late.open();
  late.click(linkButton(late));
  late.ide.ready = false;
  reply('/home/ann');
  await tick();
  assert.deepEqual(late.inserted, []);
  assert.equal(late.warnings.length, 1);
});

test('the matrix step uses array notation from version 20', () => {
  const shown = (s) => [FALLBACK, ARRAY_NOTATION].filter((text) => s.expression(text));
  const unknown = setup(); unknown.open();
  assert.deepEqual(shown(unknown), [FALLBACK], 'the version is not known yet');
  [['18.2', FALLBACK], ['19.0', FALLBACK], ['20.0', ARRAY_NOTATION], ['21.0.54424', ARRAY_NOTATION]]
    .forEach(([version, text]) => {
      const before = setup({ version }); before.open();
      assert.deepEqual(shown(before), [text], `${version}, identified before the pane opens`);
      const after = setup(); after.open(); after.identify(version);
      assert.deepEqual(shown(after), [text], `${version}, identified after the pane opens`);
      after.click(after.expression(text));
      assert.deepEqual(after.inserted, [`      ${text}`]);
    });
});

test('the matrix step follows a later interpreter of another version', () => {
  const s = setup({ version: '21.0' }); s.open();
  s.identify('19.0');
  assert.ok(s.expression(FALLBACK));
  s.identify('20.0');
  assert.ok(s.expression(ARRAY_NOTATION));
});

test('an interpreter is identified while the pane is closed', () => {
  const s = setup();
  assert.doesNotThrow(() => s.identify('21.0'));
});

test('the pane is shown at startup by default', () => {
  assert.equal(setup().D.prf.gettingStarted.getDefault(), 1);
});

test('the checkbox holds the opposite of the startup preference', () => {
  const s = setup(); s.open();
  const box = s.I.gst_hide;
  assert.equal(box.checked, false);
  box.checked = true; box.onchange({ target: box });
  assert.equal(s.D.prf.gettingStarted(), 0);
  box.checked = false; box.onchange({ target: box });
  assert.equal(s.D.prf.gettingStarted(), 1);
  s.D.prf.gettingStarted(0);
  assert.equal(box.checked, true, 'the preference changed elsewhere');

  const saved = setup({ prefs: { gettingStarted: '0' } }); saved.open();
  assert.equal(saved.I.gst_hide.checked, true, 'reopened from the menu with the preference off');
});

test('links open outside the page', () => {
  const s = setup(); s.open();
  const links = s.all('#gst a');
  assert.ok(links.some((a) => a.href === 'https://www.dyalog.com/learn/dyalog-quick-start/'));
  links.forEach((a) => {
    assert.match(a.href, /^https:\/\//);
    assert.equal(s.click(a), true, 'the page itself does not follow the link');
  });
  assert.deepEqual(plain(s.externalUrls), links.map((a) => a.href));
  assert.deepEqual(s.inserted, []);
});

// The commands and the default menu, over the menu stand-in of tests-node/html-menu.js.
function commands() {
  const dom = createJQuery();
  const $ = Object.assign(dom.$, { extend: Object.assign, err: () => {} });
  const timers = [];
  // electron: false keeps km.js off os-locale; the Tauri shim (window.__RIDE__) stays.
  const frontend = loadFrontend({
    electron: false,
    files: [
      'src/cmds.js', 'src/prf_core.js', 'src/menu_dsl.js', 'src/prf.js', 'src/prf_menu.js',
      'src/kbds.js', 'src/prf_shc_core.js', 'src/prf_shc.js', 'src/km.js', 'src/menu.js',
    ],
    extra: {
      $, document: dom.document, J: {}, setTimeout: (fn) => timers.push(fn),
    },
  });
  timers.forEach((fn) => fn());
  return { ...frontend, dom };
}

test('Help > Getting Started shows the pane and opens no web page', () => {
  const { D, dom, externalUrls } = commands();
  let shown = 0;
  D.ide = { focusedWin: {}, showGettingStarted: () => { shown += 1; } };
  D.installMenu(D.parseMenuDSL(D.prf.menu.getDefault()));
  const help = dom.doc('.menu > .m-sub').toArray()
    .find((el) => dom.doc(el).find('> .m-opener').text() === 'Help');
  const item = dom.doc(help).find('a').toArray()
    .find((el) => dom.doc(el).children('span').first().text() === 'Getting Started');
  dom.click(dom.doc(help).find('> .m-opener')[0]);
  dom.click(item);
  assert.equal(shown, 1);
  assert.deepEqual(plain(externalUrls), []);
});

test('a shortcut can be given to the command that shows the pane', () => {
  const { D } = commands();
  assert.deepEqual(plain(D.cmds.find(([code]) => code === 'GST')), ['GST', 'Getting Started', []]);
});

test('the command in a floating window shows the pane in its session window', () => {
  const { D } = commands();
  const emitted = [];
  D.ide = { floating: true, ipc: { emit: (...args) => emitted.push(args) } };
  D.commands.GST();
  assert.deepEqual(emitted, [['GST']]);

  const handlers = {}; let run = 0;
  const main = {
    commands: { GST: () => { run += 1; } },
    ide: {},
    ipc: {
      config: {},
      serve: (f) => f(),
      server: {
        start() {}, emit() {}, on: (name, f) => { handlers[name] = f; }, broadcast() {},
      },
    },
  };
  vm.runInNewContext(read('src/ipc.js'), { D: main, setTimeout, clearTimeout });
  main.IPC_Server();
  handlers.GST();
  assert.equal(run, 1);
});

// The docking code of src/ide.js over a stand-in for GoldenLayout: one row holding the
// Session's stack. `maximised` is the maximised stack: 'session', 'pane' or null.
function docking({ prefs = {}, floating = false } = {}) {
  const text = read('src/ide.js');
  const part = (from, to) => {
    const start = text.indexOf(from);
    const end = text.indexOf(to, start);
    assert.ok(start >= 0 && end > start, `src/ide.js has the code from ${from.trim()}`);
    return text.slice(start, end);
  };
  const log = []; const timers = [];
  const { D } = loadFrontend({ files: ['src/prf_core.js', 'src/prf.js'] });
  Object.keys(prefs).forEach((k) => D.prf[k](prefs[k]));
  const gl = { _maximisedItem: null };
  const stack = (name) => ({
    name,
    contentItems: [],
    toggleMaximise() {
      gl._maximisedItem = gl._maximisedItem === this ? null : this;
      log.push(['toggleMaximise', name]);
    },
    setActiveContentItem(item) { this.active = item; },
  });
  const row = {
    type: 'row',
    contentItems: [stack('session')],
    addChild(config, index) {
      const s = stack(config.componentName);
      const item = { parent: s };
      const component = { container: { parent: item } };
      component.container.close = () => {
        log.push(['close', s.name]);
        row.contentItems.splice(row.contentItems.indexOf(s), 1);
      };
      s.contentItems.push(item); s.component = component;
      row.contentItems.splice(index, 0, s);
      log.push(['add', config.componentName, config.title, index]);
    },
  };
  gl.root = {
    contentItems: [row],
    getComponentsByName: (name) => row.contentItems
      .filter((s) => s.name === name).map((s) => s.component),
  };
  const ide = {
    floating, wse: { refresh() {} }, focusMRUWin: () => log.push(['focusMRUWin']),
  };
  D.ide = ide;
  vm.runInNewContext([
    part('  ide.restoreBeforeClose =', '  gl.registerComponent('),
    part('  const togglePanel =', '  // Restore editor focus only while'),
  ].join('\n'), {
    D, ide, gl, updMenu() {}, toggleStats() {}, setTimeout: (f, ms) => timers.push([f, ms]),
  });
  return {
    D,
    ide,
    gl,
    log,
    start: () => timers.splice(0).forEach(([f]) => f()),
    stacks: () => row.contentItems.map((s) => s.name),
    stack: (name) => row.contentItems.find((s) => s.name === name),
  };
}

test('the pane opens left of the Session at startup and leaves it the focus', () => {
  const s = docking();
  assert.deepEqual(s.stacks(), ['session']);
  s.start();
  assert.deepEqual(s.stacks(), ['gst', 'session']);
  assert.deepEqual(s.log, [['add', 'gst', 'Getting Started', 0], ['focusMRUWin']]);
  assert.equal(s.ide.GSTwidth, 360);
  assert.equal(s.ide.gstw, 360);
});

test('the other panels keep their widths and sides', () => {
  const s = docking({ prefs: { wse: 1, dbg: 1 } });
  s.start();
  assert.equal(s.stacks().indexOf('dbg'), 3);
  assert.ok(s.stacks().indexOf('wse') < s.stacks().indexOf('session'));
  assert.equal(s.ide.WSEwidth, 200);
  assert.equal(s.ide.DBGwidth, 300);
});

test('the pane does not open at startup with the preference off or in a floating window', () => {
  const off = docking({ prefs: { gettingStarted: 0 } });
  off.start();
  assert.deepEqual(off.stacks(), ['session']);
  const floating = docking({ floating: true });
  floating.start();
  assert.deepEqual(floating.stacks(), ['session']);
});

test('ticking the checkbox leaves the open pane open', () => {
  const s = docking(); s.start();
  s.D.prf.gettingStarted(0);
  assert.deepEqual(s.stacks(), ['gst', 'session']);
});

test('showing the pane opens it once, whatever the preference', () => {
  const s = docking({ prefs: { gettingStarted: 0 } });
  s.ide.showGettingStarted();
  s.ide.showGettingStarted();
  assert.deepEqual(s.stacks(), ['gst', 'session']);
  assert.equal(s.D.prf.gettingStarted(), 0);
});

test('showing the pane restores a maximised stack that would cover it', () => {
  const s = docking({ prefs: { gettingStarted: 0 } });
  s.gl._maximisedItem = s.stack('session');
  s.ide.showGettingStarted();
  assert.equal(s.gl._maximisedItem, null);
  assert.deepEqual(s.log.slice(0, 2).map((x) => x[0]), ['toggleMaximise', 'add'], 'restored before the pane is added');

  s.gl._maximisedItem = s.stack('session');
  s.ide.showGettingStarted();
  assert.equal(s.gl._maximisedItem, null, 'the pane was open behind it');

  s.gl._maximisedItem = s.stack('gst');
  s.ide.showGettingStarted();
  assert.equal(s.gl._maximisedItem, s.stack('gst'), 'the pane itself stays maximised');
});

test('showing the pane brings its tab to the front of its stack', () => {
  const s = docking(); s.start();
  const stack = s.stack('gst');
  stack.active = null;
  s.ide.showGettingStarted();
  assert.equal(stack.active, stack.contentItems[0]);
});

test('closing the pane leaves the preference on and restores it first if it is maximised', () => {
  const s = docking(); s.start();
  s.gl._maximisedItem = s.stack('gst');
  s.log.length = 0;
  s.ide.hideGettingStarted();
  assert.deepEqual(s.stacks(), ['session']);
  assert.equal(s.gl._maximisedItem, null);
  assert.deepEqual(s.log, [['toggleMaximise', 'gst'], ['close', 'gst']]);
  assert.equal(s.D.prf.gettingStarted(), 1);
});
