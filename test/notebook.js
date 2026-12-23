const test = require('ava');
const { tfw } = require('./_utils');

// The notebook pane in the running app, with cells run by the interpreter.
tfw.init({ src: 'se', interpreter: true });

const TIMEOUT = 10000;

// Opens a notebook with these code cells and answers no to clearing the workspace.
const open = (c, sources, kernel = 'dyalog-kernel') => c.execute((text) => {
  $.confirm = (message, title, answer) => answer(false);
  window.testNb = D.nb.open(text, 'test.ipynb', null);
}, JSON.stringify({
  nbformat: 4,
  nbformat_minor: 5,
  metadata: { kernelspec: { name: kernel } },
  cells: sources.map((source) => ({
    cell_type: 'code', source, metadata: {}, outputs: [],
  })),
}));

// Runs every cell; resolves to the text of each cell's outputs.
const runAll = async (c) => {
  await c.waitUntil(
    async () => c.execute(() => !window.testNb.runAllBtn.disabled),
    { timeout: TIMEOUT, timeoutMsg: 'the notebook cannot run' },
  );
  await c.execute(() => window.testNb.runAll());
  await c.waitUntil(
    async () => c.execute(() => window.testNb.stopBtn.disabled),
    { timeout: TIMEOUT, timeoutMsg: 'the notebook did not finish' },
  );
  return c.execute(() => window.testNb.outEls.map((e) => e.textContent.trim()));
};

test('notebook cells define functions, classes and namespaces (#338)', async (t) => {
  const c = t.context.app.client;
  await open(c, [
    "]dinput\nr←{a}nbFoo nums;s\n:If 1\n    s←'got '\n:EndIf\nr←s,⍕nums", 'nbFoo 1 2',
    `∇ r←nbLong x\n${'r←x ⍝ a long function\n'.repeat(100)}r←x+1\n∇`, 'nbLong 1',
    ':Class nbCl\n    :Field Public v\n    ∇ Ctor x\n      :Access Public\n      :Implements Constructor\n      v←x\n    ∇\n:EndClass',
    '(⎕NEW nbCl 7).v',
    ']dinput\n:Namespace nbNs\n    ∇ r←dbl x\n      r←2×x\n    ∇\n:EndNamespace', 'nbNs.dbl 4',
  ]);
  t.deepEqual(await runAll(c), ['', 'got 1 2', '', '2', '', '7', '', '8']);
});

test('HTML output in a notebook shows bold and italic text (#338)', async (t) => {
  const c = t.context.app.client;
  await open(c, ["'t'(3500⌶)'<b>bold</b> <i>italic</i>'"]);
  await runAll(c);
  t.deepEqual(await c.execute(() => {
    const style = (s) => getComputedStyle(window.testNb.el.querySelector(`.nb_html ${s}`));
    return [style('b').fontWeight, style('i').fontStyle];
  }), ['700', 'italic']);
});

test('a notebook for another kernel is read-only and not coloured as APL (#338)', async (t) => {
  const c = t.context.app.client;
  await open(c, ["def f(x):\n    return 'a'  # ⍝"], 'python3');
  t.deepEqual(await c.execute(() => {
    const [ed] = window.testNb.editors;
    return [ed.getModel().getLanguageId(), ed.getOption(monaco.editor.EditorOption.readOnly)];
  }), ['plaintext', true]);
});
