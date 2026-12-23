// View > HTML Output: one radio group for where 3500⌶ pages are shown, kept in
// the preference htmlOutput. The real cmds.js, prf.js, prf_menu.js, km.js and
// menu.js run against a stand-in DOM (tests-node/support/dom.js).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { loadFrontend, root } = require('./support/frontend');
const { createJQuery } = require('./support/dom');

const plain = (x) => JSON.parse(JSON.stringify(x));
const files = [
  'src/cmds.js', 'src/prf_core.js', 'src/menu_dsl.js', 'src/prf.js', 'src/prf_menu.js',
  'src/kbds.js', 'src/prf_shc_core.js', 'src/prf_shc.js', 'src/km.js',
];
const PLACES = { HTW: 'window', HTP: 'pane', HTS: 'session' };
const LABELS = { window: 'Window', pane: 'Pane', session: 'Session' };

function setup({ saved = {}, tauri = true } = {}) {
  const dom = createJQuery();
  const $ = Object.assign(dom.$, { extend: Object.assign, err: () => {} });
  // electron: false keeps km.js off os-locale.
  const { D, context, store } = loadFrontend({
    electron: false, tauri, files, extra: { $, document: dom.document, J: {} },
  });
  Object.assign(store, saved);
  vm.runInContext(fs.readFileSync(path.join(root, 'src/menu.js'), 'utf8'), context, { filename: 'src/menu.js' });
  const api = {
    D,
    rebuilds: 0,
    // What src/ide.js does: a change of the preference rebuilds the menu.
    install() {
      D.ide = {
        focusedWin: {},
        updMenu: () => { api.rebuilds += 1; D.installMenu(D.parseMenuDSL(D.prf.menu())); },
      };
      D.prf.htmlOutput(() => D.ide.updMenu());
      D.installMenu(D.parseMenuDSL(D.prf.menu()));
    },
    view: () => dom.doc('.menu > .m-sub').toArray()
      .find((el) => dom.doc(el).find('> .m-opener').text() === 'View'),
    item: (label) => {
      const sub = dom.doc(api.view()).find('.m-sub').toArray()
        .find((el) => dom.doc(el).children('a').first().children('span')
          .first()
          .text() === 'HTML Output');
      return dom.doc(sub).find('a').toArray()
        .find((el) => dom.doc(el).children('span').first().text() === label);
    },
    checked: () => Object.values(LABELS)
      .filter((label) => dom.doc(api.item(label)).hasClass('m-checked')),
    choose(label) {
      dom.click(dom.doc(api.view()).find('> .m-opener')[0]);
      dom.click(api.item(label));
    },
  };
  return api;
}

test('View > HTML Output offers Window, Pane and Session as one radio group, also in a browser', () => {
  [true, false].forEach((tauri) => {
    const { D } = setup({ tauri });
    const view = D.parseMenuDSL(D.prf.menu()).find((x) => x[''] === '&View');
    const output = view.items.find((x) => x[''].replace('&', '') === 'HTML Output');
    assert.ok(output, 'the View menu has the submenu');
    assert.deepEqual(plain(output.items.map((x) => [x[''].replace('&', ''), x.cmd])), [
      ['Window', 'HTW'], ['Pane', 'HTP'], ['Session', 'HTS'],
    ]);
    const groups = new Set(output.items.map((x) => x.group));
    assert.equal(groups.size, 1);
    assert.ok([...groups][0], 'the items share a group');
  });
});

test('Window is chosen by default', () => {
  const api = setup();
  api.install();
  assert.equal(api.D.prf.htmlOutput(), 'window');
  assert.deepEqual(api.checked(), ['Window']);
});

test('exactly the chosen place is marked', () => {
  Object.entries(LABELS).forEach(([place, label]) => {
    const api = setup({ saved: { htmlOutput: place } });
    api.install();
    assert.deepEqual(api.checked(), [label]);
  });
});

test('a saved value that names no place is marked as Window', () => {
  const api = setup({ saved: { htmlOutput: 'elsewhere' } });
  api.install();
  assert.deepEqual(api.checked(), ['Window']);
});

test('choosing a place saves it and moves the mark', () => {
  const api = setup();
  api.install();
  ['Session', 'Pane', 'Window'].forEach((label) => {
    api.choose(label);
    assert.equal(LABELS[api.D.prf.htmlOutput()], label);
    assert.deepEqual(api.checked(), [label]);
  });
});

test('choosing the place already set rebuilds the menu, since a native radio item unchecks itself', () => {
  Object.entries(PLACES).forEach(([cmd, place]) => {
    const api = setup({ saved: { htmlOutput: place } });
    api.install();
    api.D.commands[cmd]();
    assert.equal(api.rebuilds, 1, cmd);
    assert.equal(api.D.prf.htmlOutput(), place);
  });
});

test('the commands are listed for the Shortcuts preference and have no default keys', () => {
  const { D } = setup();
  const described = D.cmds.filter(([c]) => c in PLACES);
  assert.deepEqual(plain(described), [
    ['HTP', 'HTML output: pane', []],
    ['HTS', 'HTML output: Session', []],
    ['HTW', 'HTML output: window', []],
  ]);
});

test('browser-only Ride connects once the frame page has loaded, as Dyalog serves no files after that', async () => {
  const init = fs.readFileSync(path.join(root, 'src/init.js'), 'utf8');
  const start = init.indexOf('      let ws;');
  let sockets = 0;
  let loaded;
  const context = vm.createContext({
    D: {
      IDE: function IDE() {},
      loadHtmlFrame: () => new Promise((resolve) => { loaded = resolve; }),
    },
    WebSocket: function WebSocket() { sockets += 1; },
    loc: { protocol: 'http:', host: 'localhost' },
    document: { fonts: [], styleSheets: [] },
    setTimeout() {},
  });
  vm.runInContext(`(() => {${init.slice(start, init.indexOf('\n    }\n    // Tauri', start))}})()`, context);
  const settle = () => new Promise((resolve) => { setImmediate(resolve); });
  await settle();
  assert.equal(sockets, 0);
  loaded();
  await settle();
  assert.equal(sockets, 1);
});
