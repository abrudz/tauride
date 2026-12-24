// npm run test:unit
// The Threads and SI Stack panes (src/dbg.js) over the real list control (src/listview.js):
// the thread table sorted by thread id, HTML-escaped cells, selecting a stack entry or a
// thread sending the matching message, and the toolbar buttons. The page's DOM is replaced
// by small elements that record innerHTML and handlers; nothing here needs a display.
// Also the preferences, menu items and commands that show the panes. test/debug-panes.js
// covers their places in the layout.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFrontend } = require('./support/frontend');

const escapeHtml = (x) => `${x}`.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function setup() {
  const sent = [];
  const classes = [];
  const stats = [];
  const toolbar = {};
  const element = () => ({
    hidden: true, innerHTML: '', className: '', querySelectorAll: () => [],
  });
  const I = {
    threads_pane: element(), sistack_pane: element(), sistack: element(), threads: element(),
  };
  const $ = Object.assign((arg) => {
    if (arg === I.threads_pane) {
      return {
        find: () => ({
          mousedown: (f) => { toolbar.mousedown = f; },
          on: (events, f) => { toolbar[events] = f; },
          click: (f) => { toolbar.click = f; },
        }),
      };
    }
    if (typeof arg === 'string') return { text: (t) => ({ html: () => escapeHtml(t) }) };
    return {
      removeClass: (c) => { classes.push(['remove', c]); },
      addClass: (c) => { classes.push(['add', c]); },
    };
  }, { extend: Object.assign });
  const { D } = loadFrontend({ files: ['src/listview.js', 'src/dbg.js'], extra: { I, $ } });
  D.send = (name, args) => sent.push([name, JSON.parse(JSON.stringify(args))]);
  D.ide = { refreshStats: () => stats.push(1) };
  const threads = new D.Threads();
  const sistack = new D.SIStack();
  const row = (list, index) => ({
    className: 'stackitem ctl_listview_item',
    dataset: { itemid: String(index) },
    parentNode: list,
  });
  return {
    D, threads, sistack, I, sent, classes, stats, toolbar, row,
  };
}

const thread = (tid, description = 'd', state = 's', flags = '') => ({
  tid, description, state, flags,
});

test('both lists are shown, empty, with their no-item messages', () => {
  const { I } = setup();
  assert.equal(I.threads_pane.hidden, 0);
  assert.equal(I.sistack_pane.hidden, 0);
  assert.equal(I.sistack.hidden, 0);
  assert.match(I.sistack.innerHTML, /<tr><td>&lt;no stack&gt;<\/td><\/tr>/);
  assert.match(I.threads.innerHTML, /<tr><td>&lt;no threads&gt;<\/td><\/tr>/);
  assert.equal(I.threads.className, 'ctl_listview');
});

test('threads are listed in thread id order with every column escaped', () => {
  const { threads, I } = setup();
  threads.list.render([
    thread(3, 'c', 'Paused', 'x'), thread(-1, '<main>', 'Run', ''), thread(2, 'b&b', 'Wait', ''),
  ]);
  const ids = [...I.threads.innerHTML.matchAll(/class=thread_tid>(-?\d+)</g)].map((m) => +m[1]);
  assert.deepEqual(ids, [-1, 2, 3]);
  assert.match(I.threads.innerHTML, /class=thread_desc>&lt;main&gt;<\/td>/);
  assert.match(I.threads.innerHTML, /class=thread_desc>b&amp;b<\/td>/);
  assert.match(I.threads.innerHTML, /class=thread_state>Paused<\/td><td class=thread_tid>3<\/td><td class=thread_flags>x</);
  assert.equal((I.threads.innerHTML.match(/threaditem ctl_listview_item/g) || []).length, 3);
});

test('rendering an empty array goes back to the no-threads message', () => {
  const { threads, I } = setup();
  threads.list.render([thread(1)]);
  threads.list.render([]);
  assert.match(I.threads.innerHTML, /&lt;no threads&gt;/);
});

test('clicking a thread row switches to that thread by its id, after sorting', () => {
  const {
    threads, I, sent, row, classes,
  } = setup();
  threads.list.render([thread(9, 'nine'), thread(4, 'four'), thread(6, 'six')]);
  I.threads.onclick({ target: row(I.threads, 0) });
  I.threads.onclick({ target: row(I.threads, 2) });
  assert.deepEqual(sent, [['SetThread', { tid: 4 }], ['SetThread', { tid: 9 }]]);
  assert.deepEqual(threads.list.selected, thread(9, 'nine'));
  assert.deepEqual(classes.filter((c) => c[0] === 'add'), [['add', 'selected'], ['add', 'selected']]);
});

test('a click inside a cell selects its row', () => {
  const { threads, I, sent } = setup();
  threads.list.render([thread(7)]);
  const rowEl = {
    className: 'threaditem ctl_listview_item', dataset: { itemid: '0' }, parentNode: I.threads,
  };
  const cell = { className: 'thread_desc', parentNode: rowEl };
  I.threads.onclick({ target: cell });
  assert.deepEqual(sent, [['SetThread', { tid: 7 }]]);
});

test('a click on the list outside any row sends nothing', () => {
  const { threads, I, sent } = setup();
  threads.list.render([thread(7)]);
  I.threads.onclick({ target: { className: '', parentNode: I.threads } });
  assert.deepEqual(sent, []);
});

test('stack entries are shown in order, escaped, and selecting one sets the SI stack', () => {
  const {
    sistack, I, sent, row,
  } = setup();
  sistack.list.render([{ description: '#.f[3] <x>' }, { description: '#.g[1]' }]);
  assert.match(I.sistack.innerHTML, /class=stack_desc> #\.f\[3\] &lt;x&gt;<\/td>/);
  assert.ok(I.sistack.innerHTML.indexOf('#.f[3]') < I.sistack.innerHTML.indexOf('#.g[1]'));
  I.sistack.onclick({ target: row(I.sistack, 1) });
  I.sistack.onclick({ target: row(I.sistack, 0) });
  assert.deepEqual(sent, [
    ['SetSIStack', { stack: '#.g[1]' }], ['SetSIStack', { stack: '#.f[3] <x>' }],
  ]);
});

test('the SI stack keeps the interpreter order (it is not sorted)', () => {
  const { sistack, I } = setup();
  sistack.list.render([{ description: 'z' }, { description: 'a' }]);
  const at = (d) => I.sistack.innerHTML.indexOf(`class=stack_desc> ${d}<`);
  assert.ok(at('z') > 0 && at('z') < at('a'));
});

test('Continue sends the selected thread, RestartThreads sends nothing else, Refresh asks for stats', () => {
  const {
    threads, I, sent, row, stats,
  } = setup();
  threads.list.render([thread(2), thread(5)]);
  I.threads.onclick({ target: row(I.threads, 1) });
  sent.length = 0;
  threads.RM();
  threads.MA();
  threads.TFR();
  assert.deepEqual(sent, [['Continue', { win: 5 }], ['RestartThreads', {}]]);
  assert.equal(stats.length, 1);
});

test('before any selection Continue names thread 0', () => {
  const { threads, sent } = setup();
  threads.RM();
  assert.deepEqual(sent, [['Continue', { win: 0 }]]);
});

test('a toolbar button click runs the command named in its class and is consumed', () => {
  const { threads, toolbar, sent } = setup();
  threads.list.selected = thread(3);
  const button = (name) => ({ matches: (s) => s === '.tb_btn', className: `tb_btn tb_${name}` });
  assert.equal(toolbar.click({ currentTarget: button('RM') }), false);
  assert.equal(toolbar.click({ currentTarget: button('MA') }), false);
  assert.deepEqual(sent, [['Continue', { win: 3 }], ['RestartThreads', {}]]);
  assert.equal(toolbar.click({ currentTarget: { matches: () => false, className: 'other' } }), true);
  assert.equal(toolbar.click({ currentTarget: button('ZZ') }), false, 'an unknown button does nothing');
});

test('toolbar buttons show an armed state while the mouse is down', () => {
  const { toolbar } = setup();
  const prevented = [];
  const classes = new Set(['tb_btn']);
  const target = {
    matches: (s) => s === '.tb_btn',
    className: 'tb_btn',
    classList: { remove: (c) => classes.add(`removed:${c}`) },
  };
  toolbar.mousedown({ currentTarget: target, preventDefault: () => prevented.push('down') });
  assert.equal(target.className, 'tb_btn armed');
  toolbar['mouseout mouseup']({ currentTarget: target, preventDefault: () => prevented.push('up') });
  assert.ok(classes.has('removed:armed'));
  assert.deepEqual(prevented, ['down', 'up']);
});

const FILES = [
  'src/cmds.js', 'src/prf_core.js', 'src/menu_dsl.js', 'src/prf.js', 'src/prf_menu.js',
  'src/kbds.js', 'src/prf_shc_core.js', 'src/prf_shc.js', 'src/km.js',
];
const frontend = (stored) => loadFrontend({
  electron: false, files: FILES, stored, extra: { document: {}, J: {} },
}).D;
const shown = (D) => [D.prf.threads(), D.prf.sistack()];
const item = (D, menu, name) => D.parseMenuDSL(menu).find((x) => x[''].replace(/&/g, '') === 'View')
  .items.find((x) => x[''] === name);

test('neither pane is shown in a new profile', () => {
  assert.deepEqual(shown(frontend({})), [0, 0]);
});

test('a profile that showed the one pane with both lists shows both panes', () => {
  const D = frontend({ dbg: '1', colourSchemeFollowSystem: '1' });
  assert.deepEqual(shown(D), [1, 1]);
  assert.equal(D.prf.dbg(), 0, 'closing the panes is not undone at the next start');
  assert.deepEqual(shown(frontend({ colourSchemeFollowSystem: '1' })), [0, 0]);
});

test('View has an item for each pane, checked while it is shown, in place of Show Debug', () => {
  const D = frontend({});
  const menu = D.prf.menu.getDefault();
  assert.equal(item(D, menu, 'Show Debug'), undefined);
  for (const [name, code, prf] of [['Show Threads', 'THR', 'threads'], ['Show SI Stack', 'SIS', 'sistack']]) {
    assert.equal(item(D, menu, name).cmd, code);
    assert.equal(!!item(D, menu, name).checkBoxPref(), false);
    item(D, menu, name).action();
    assert.equal(D.prf[prf](), 1);
    assert.equal(!!item(D, menu, name).checkBoxPref(), true);
  }
});

test('a shortcut can be chosen for each pane', () => {
  const codes = frontend({}).cmds.map((x) => x[0]);
  assert.ok(codes.includes('THR'));
  assert.ok(codes.includes('SIS'));
});

test('Show Debug in a saved menu shows both panes, or hides those that are shown', () => {
  const D = frontend({});
  const debug = () => item(D, '&View\n  Show Debug =DBG\n  Preferences =PRF', 'Show Debug');
  assert.equal(!!debug().checkBoxPref(), false);
  debug().action();
  assert.deepEqual(shown(D), [1, 1]);
  D.prf.threads(0);
  assert.equal(!!debug().checkBoxPref(), true);
  debug().action();
  assert.deepEqual(shown(D), [0, 0]);
});
