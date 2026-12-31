// npm run test:unit
// Strong interrupt, by the platform of the interpreter and its prompt. On Windows, an interrupt
// does not end ⍞ input. It stays pending and makes the interpreter drop the next message, which
// is the answer.
const assert = require('node:assert/strict');
const test = require('node:test');
const { loadFrontend } = require('./support/frontend');

const files = ['src/cmds.js', 'src/prf_core.js', 'src/prf.js', 'src/kbds.js', 'src/prf_shc_core.js', 'src/prf_shc.js', 'src/km.js'];

const interrupt = (platform, promptType) => {
  const said = [];
  const { D } = loadFrontend({
    platform: 'linux',
    electron: false,
    files,
    extra: {
      setTimeout() {}, J: {}, document: {}, toastr: { warning: (text) => said.push(text) },
    },
  });
  const sent = [];
  D.send = (name) => sent.push(name);
  D.ide = { promptType };
  D.remoteIdentification = platform && { platform };
  const result = D.commands.SI();
  return { sent, said, result };
};

test('Strong interrupt asks for an answer at ⍞ input on Windows, and sends nothing', () => {
  const { sent, said, result } = interrupt('Windows-64', 4);
  assert.deepEqual(sent, []);
  assert.match(said.join(), /Enter an answer/);
  assert.equal(result, false);
});
test('Strong interrupt is sent in every other state on Windows', () => {
  [0, 1, 2, 3].forEach((prompt) => {
    const { sent, said } = interrupt('Windows-64', prompt);
    assert.deepEqual([sent, said], [['StrongInterrupt'], []], `${prompt}`);
  });
});
test('Strong interrupt is sent at ⍞ input on other platforms', () => {
  ['Linux-64', 'Mac-64', undefined].forEach((x) => {
    const { sent, said } = interrupt(x, 4);
    assert.deepEqual([sent, said], [['StrongInterrupt'], []], `${x}`);
  });
});
