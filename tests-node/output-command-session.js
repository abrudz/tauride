/* eslint-disable max-classes-per-file -- the test doubles are small classes */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = process.env.TAURIDE_TEST_ROOT || path.resolve(__dirname, '..');
// eslint-disable-next-line import/no-dynamic-require -- the root comes from the environment
const ideCore = require(path.resolve(root, 'src', 'ide_core.js'));
const source = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));

function load() {
  const sent = []; const errors = []; const emitted = [];
  class Range {
    constructor(startLineNumber, startColumn, endLineNumber, endColumn) {
      Object.assign(this, {
        startLineNumber, startColumn, endLineNumber, endColumn,
      });
    }
  }
  class Selection extends Range {
    constructor(
      selectionStartLineNumber,
      selectionStartColumn,
      positionLineNumber,
      positionColumn,
    ) {
      super(selectionStartLineNumber, selectionStartColumn, positionLineNumber, positionColumn);
      Object.assign(this, {
        selectionStartLineNumber, selectionStartColumn, positionLineNumber, positionColumn,
      });
    }
  }
  const pref = () => 0;
  const D = {
    prf: new Proxy({}, { get: () => pref }),
    send: (...x) => sent.push(plain(x)),
    refreshInlineTracingMenu() {},
    refreshOutputCommandMenu() {},
    wins: {},
  };
  const context = vm.createContext({
    D,
    I: {},
    window: {},
    console,
    monaco: { Range, Selection, editor: { EditorOption: { lineHeight: 1 } } },
    toastr: { warning: (x) => errors.push(x), error: (x) => errors.push(x) },
    $: { err: (x) => errors.push(x) },
    setTimeout() {},
    clearTimeout() {},
  });
  ['src/ide.js', 'src/se.js', 'src/ed.js'].forEach((file) => vm.runInContext(source(file), context));
  const ide = Object.assign(Object.create(D.IDE.prototype), {
    connected: true,
    promptReceived: true,
    promptType: 1,
    pending: [],
    inputOperation: null,
    wins: {},
    hadErr: -1,
    getStats() {},
    quiescent: () => true,
    ipc: { emit: (...x) => emitted.push(plain(x)) },
  });
  D.ide = ide; D.wins = ide.wins; context.ide = ide;
  const text = source('src/ide.js');
  const handler = (name, next) => {
    const begin = text.indexOf(`    ${name}(`);
    return vm.runInContext(`({${text.slice(begin, text.indexOf(`    ${next}(`, begin))}}).${name}`, context);
  };
  return {
    D, ide, sent, errors, emitted, Range, Selection, handler,
  };
}

function session(api, dirty = true) {
  let value = dirty ? '      changed history\n2\n      ⍝ unsent draft' : '      1+1\n2\n      ';
  let selections = [new api.Selection(3, 10, 3, 17)];
  const offset = (line, column) => {
    const lines = value.split('\n');
    return lines.slice(0, line - 1).reduce((sum, s) => sum + s.length + 1, 0) + column - 1;
  };
  const model = {
    getValue: () => value,
    getLinesContent: () => value.split('\n'),
    getLineCount: () => value.split('\n').length,
    getLineContent: (line) => value.split('\n')[line - 1] || '',
    getLineMaxColumn: (line) => (value.split('\n')[line - 1] || '').length + 1,
    _commandManager: { clear() {} },
  };
  const me = {
    getModel: () => model,
    getValue: () => value,
    getPosition: () => ({
      lineNumber: selections[0].positionLineNumber,
      column: selections[0].positionColumn,
    }),
    getSelections: () => selections,
    setSelections: (s) => {
      selections = s.map((x) => new api.Selection(
        x.selectionStartLineNumber,
        Math.min(x.selectionStartColumn, model.getLineMaxColumn(x.selectionStartLineNumber)),
        x.positionLineNumber,
        Math.min(x.positionColumn, model.getLineMaxColumn(x.positionLineNumber)),
      ));
    },
    setPosition: (p) => {
      selections = [new api.Selection(p.lineNumber, p.column, p.lineNumber, p.column)];
    },
    executeEdits(_, edits, s) {
      edits.forEach((e) => {
        const a = offset(e.range.startLineNumber, e.range.startColumn);
        const b = offset(e.range.endLineNumber, e.range.endColumn);
        value = value.slice(0, a) + e.text + value.slice(b);
      });
      if (s) selections = s;
    },
    getOption: () => 20,
    onKeyDown: () => ({ dispose() {} }),
    updateOptions() {},
    revealLine() {},
    setScrollLeft() {},
    getScrollTop: () => 0,
    setScrollTop() {},
    getTopForLineNumber: (line) => line * 20,
  };
  const se = Object.assign(Object.create(api.D.Se.prototype), {
    ide: api.ide,
    id: 0,
    me,
    promptType: 1,
    dirty: dirty ? { 1: '      1+1', 3: '      ' } : {},
    lines: [{ text: '      1+1\n', type: 14 }, { text: '2\n', type: 1 }],
    multiLineBlocks: {},
    lineEditor: {},
    taBuffer: [],
    dom: { clientHeight: 100 },
    setDecorations() {},
    setPendent() {},
    focus() {},
  });
  me.dyalogCmds = se;
  api.ide.wins[0] = se; api.ide.focusedWin = se;
  return se;
}

function setupSend(api) {
  Object.assign(api.ide, {
    pasteSources: new Set(),
    pasteStarts: new Map(),
    pasteFinishes: new Map(),
    saveRequests: new Map(),
  });
  const text = source('src/ide.js');
  vm.runInNewContext(text.slice(text.indexOf('  if (!ide.floating)'), text.indexOf('  // The interpreter')), {
    ide: api.ide, D: api.D,
  });
}

function promptHandler(api, se) {
  api.ide.updateInputState = () => {};
  return ideCore.sessionHandlers({
    ide: api.ide, D: api.D, eachWin: (f) => f(se), monaco: { Range: api.Range }, setTimeout() {},
  }).SetPromptType;
}

function server(api) {
  const handlers = {}; const broadcasts = [];
  api.D.ipc = {
    config: {},
    serve: (f) => f(),
    server: {
      start() {},
      emit() {},
      on: (name, callback) => { handlers[name] = callback; },
      broadcast: (...args) => broadcasts.push(plain(args)),
    },
  };
  vm.runInNewContext(source('src/ipc.js'), { D: api.D, setTimeout, clearTimeout });
  api.D.IPC_Server();
  return { handlers, broadcasts };
}

// A command of Ride's own that prints in the Session, as inline inspection does.
const print = (api, text) => {
  api.ide.wins[0].preserveDraft = true;
  api.D.send('Execute', { text: `${text}\n`, trace: 0 });
};

test('expressions can run silently only at the ready prompt of a connected, idle interpreter', () => {
  const api = load(); session(api);
  const can = () => api.ide.canRunOutputCommand();
  assert.equal(can(), true);
  for (const [name, values] of Object.entries({
    promptType: [0, 2, 3, 4, 5, 99],
    inputOperation: [{}],
    inlineInspection: [{}],
    pending: [['later']],
    promptReceived: [false],
    connected: [false],
    dead: [true],
    quiescent: [() => false],
  })) {
    const usual = api.ide[name];
    values.forEach((value) => {
      api.ide[name] = value;
      assert.equal(can(), false, `${name} ${JSON.stringify(value)}`);
    });
    api.ide[name] = usual;
    assert.equal(can(), true);
  }
});

test('output of another thread keeps the draft, modified history and selections', () => {
  const api = load(); const se = session(api);
  se.me.setSelections([new api.Selection(1, 3, 1, 10), new api.Selection(3, 19, 3, 10)]);
  se.add([{ text: 'from a ', type: 1 }]);
  se.add([{ text: 'thread\n', type: 1 }]);
  assert.deepEqual(se.me.getValue().split('\n'), [
    '      changed history', '2', 'from a thread', '      ⍝ unsent draft',
  ]);
  assert.deepEqual(se.me.getSelections().map((x) => [
    x.selectionStartLineNumber, x.selectionStartColumn, x.positionLineNumber, x.positionColumn,
  ]), [[1, 3, 1, 10], [4, 19, 4, 10]]);
  assert.deepEqual(plain(se.dirty), { 1: '      1+1', 4: '      ' });
});

test('a repeated ready prompt, as after output of another thread, leaves the caret and selection', () => {
  const api = load(); const se = session(api);
  const before = plain(se.me.getSelections());
  promptHandler(api, se)({ type: 1 });
  assert.deepEqual(plain(se.me.getSelections()), before);
  assert.equal(se.me.getValue().split('\n').at(-1), '      ⍝ unsent draft');
});

test('a line that opens multi-line input is followed by the new input line at once', () => {
  for (const text of ['      ', '[1]  ']) {
    const api = load(); const se = session(api, false); setupSend(api);
    se.me.setSelections([new api.Selection(3, 7, 3, 7)]);
    api.D.send('Execute', { text: '      opens\n', trace: 0 });
    se.add([{ text: '      opens\n', type: 14 }]);
    se.add([{ text, type: 1, group: 1 }]);
    assert.deepEqual(se.me.getValue().split('\n'), ['      1+1', '2', '      opens', text]);
    const at = se.me.getPosition();
    assert.deepEqual([at.lineNumber, at.column], [4, text.length + 1]);
  }
});

test('output of another thread leaves an empty prompt clean', () => {
  const api = load(); const se = session(api, false);
  se.me.setSelections([new api.Selection(3, 7, 3, 7)]);
  se.add([{ text: 'from a thread\n', type: 1 }]);
  assert.deepEqual(se.me.getValue().split('\n'), ['      1+1', '2', 'from a thread', '      ']);
  assert.deepEqual([se.me.getPosition().lineNumber, se.me.getPosition().column], [4, 7]);
  assert.deepEqual(plain(se.dirty), {});
});

for (const echo of ['EchoInput', 'AppendSessionOutput']) {
  test(`${echo} output settings preserve draft, modified history, partial query/help output and selections`, () => {
    const api = load(); const se = session(api); setupSend(api);
    se.me.setSelections([new api.Selection(1, 3, 1, 10), new api.Selection(3, 19, 3, 10)]);
    print(api, ']box ?');
    const prompt = promptHandler(api, se);
    prompt({ type: 0 });
    if (echo === 'EchoInput') api.handler('EchoInput', 'GotoWindow')({ input: ']box ?\n' });
    else se.add([{ text: ']box ?\n', type: 14 }]);
    se.add([{ text: 'Boxing is ', type: 1 }]);
    se.add([{ text: 'on\n', type: 1 }]);
    prompt({ type: 1 });
    assert.deepEqual(se.me.getValue().split('\n'), [
      '      changed history', '2', ']box ?', 'Boxing is on', '      ⍝ unsent draft',
    ]);
    const selections = se.me.getSelections();
    assert.equal(selections[0].selectionStartLineNumber, 1);
    assert.equal(selections[1].selectionStartLineNumber, 5);
    assert.equal(selections[1].selectionStartColumn, 19);
    assert.equal(selections[1].positionColumn, 10);
    assert.equal(se.dirty[1], '      1+1');
    assert.equal(se.dirty[5], '      ');
    assert.ok(!se.preserveDraft);
    assert.equal(api.ide.canRunOutputCommand(), true);
  });
}

for (const historySelection of [false, true]) {
  test(`output command restores a clean prompt with ${historySelection ? 'reversed history selection' : 'the normal prompt caret'}`, () => {
    const api = load(); const se = session(api, false); setupSend(api);
    se.me.setSelections(historySelection
      ? [new api.Selection(1, 10, 1, 7)] : [new api.Selection(3, 7, 3, 7)]);
    print(api, ']box on -style=max');
    const prompt = promptHandler(api, se);
    prompt({ type: 0 });
    se.add([{ text: ']box on -style=max\n', type: 14 }]);
    se.add([{ text: 'Was -style=min\n', type: 1 }]);
    prompt({ type: 1 });
    assert.deepEqual(se.me.getModel().getLinesContent(), [
      '      1+1', '2', ']box on -style=max', 'Was -style=min', '      ',
    ]);
    const selection = se.me.getSelections()[0];
    assert.equal(selection.selectionStartLineNumber, historySelection ? 1 : 5);
    assert.equal(selection.positionLineNumber, historySelection ? 1 : 5);
    assert.equal(selection.selectionStartColumn, historySelection ? 10 : 7);
    assert.equal(selection.positionColumn, 7);
    assert.deepEqual(plain(se.dirty), {}, 'a clean prompt stays clean');
    assert.ok(!se.preserveDraft);
  });
}

test('clean prompt remains separate from partial and chunked command output', () => {
  const api = load(); const se = session(api, false); setupSend(api);
  se.me.setSelections([new api.Selection(3, 7, 3, 7)]);
  print(api, ']box ?');
  const prompt = promptHandler(api, se);
  prompt({ type: 0 });
  se.add([{ text: ']box ?\n', type: 14 }]);
  se.add([{ text: 'Boxing is ', type: 1 }]);
  assert.deepEqual(se.me.getModel().getLinesContent().slice(-2), ['Boxing is ', '      ']);
  se.add([{ text: 'on\n', type: 1 }]);
  prompt({ type: 1 });
  assert.deepEqual(se.me.getModel().getLinesContent().slice(-2), ['Boxing is on', '      ']);
  assert.equal(se.me.getPosition().column, 7);
  assert.deepEqual(plain(se.dirty), {}, 'completed output leaves a clean prompt');
  se.undoChanges();
  assert.deepEqual(se.me.getModel().getLinesContent().slice(-2), ['Boxing is on', '      ']);
});

test('generic preservation releases on ready or unexpected input prompts without an inline marker', () => {
  for (const type of [1, 2, 4]) {
    const api = load(); const se = session(api);
    se.preserveDraft = true;
    const prompt = promptHandler(api, se);
    prompt({ type: 0 });
    api.handler('EchoInput', 'GotoWindow')({ input: ']rows ?\n' });
    prompt({ type });
    assert.ok(!se.preserveDraft, `prompt ${type} releases the preservation scope`);
    assert.equal(se.me.getValue().split('\n').at(-1), '      ⍝ unsent draft');
  }
});

test('output command failure retains canonical error output and releases preservation on prompt return', () => {
  const api = load(); const se = session(api); setupSend(api);
  print(api, ']box on -style=max');
  const prompt = promptHandler(api, se);
  prompt({ type: 0 });
  se.add([{ text: 'command unavailable\n', type: 5 }]);
  ideCore.sessionHandlers({ ide: api.ide, D: api.D }).HadError();
  prompt({ type: 1 });
  assert.ok(se.me.getValue().includes('command unavailable'));
  assert.equal(se.me.getValue().split('\n').at(-1), '      ⍝ unsent draft');
  assert.ok(!se.preserveDraft);
  api.ide.updTitle = () => {};
  api.ide.dom = { classList: { add() {} } }; se.die = () => {};
  print(api, ']rows ?');
  api.ide.die();
  assert.ok(!se.preserveDraft);
  assert.equal(api.ide.canRunOutputCommand(), false);
});

test('a floating window is not ready until its main window has said so', () => {
  const api = load();
  const floating = Object.assign(Object.create(api.D.IDE.prototype), {
    floating: true, connected: true, promptType: 1,
  });
  assert.equal(floating.canRunOutputCommand(), false);
  floating.outputCommandAvailable = true;
  assert.equal(floating.canRunOutputCommand(), true);
});

test('output menu readiness refreshes when inline readiness is unchanged', () => {
  const api = load(); session(api); const own = server(api);
  assert.equal(typeof api.ide.refreshOutputCommandState, 'function');
  api.ide.refreshInlineInspectionState();
  assert.ok(own.broadcasts.some(([name, value]) => name === 'outputCommandState' && value === true));
  api.ide.promptType = 2;
  api.ide.refreshInlineInspectionState();
  assert.ok(
    own.broadcasts.some(([name, value]) => name === 'outputCommandState' && value === false),
    'ordinary Session input-mode changes refresh without an inline tracer',
  );
});
