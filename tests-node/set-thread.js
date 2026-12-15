const assert = require('node:assert/strict');
const test = require('node:test');
const ideCore = require('../src/ide_core');

function replySetThread() {
  const warnings = [];
  const ide = {};
  const { ReplySetThread: reply } = ideCore.statusHandlers({
    ide,
    D: {},
    I: {},
    toggleStats() {},
    updMenu() {},
    toastr: { warning: (...a) => warnings.push(a) },
  });
  return { reply, warnings };
}

test('a thread switch that succeeds says nothing', () => {
  const { reply, warnings } = replySetThread();
  reply({ tid: 2, rc: 2, message: '' });
  assert.deepEqual(warnings, []);
});

test('a refused thread switch shows the interpreter message', () => {
  const { reply, warnings } = replySetThread();
  reply({ tid: 1, rc: -1, message: 'Could not switch to thread.' });
  assert.deepEqual(warnings, [['Could not switch to thread.', 'Switch thread']]);
});

// Dyalog 20.0 and 21.0 answer a thread they did not switch to with the
// current thread's id and no message.
test('a thread switch answered with another thread is reported', () => {
  const { reply, warnings } = replySetThread();
  reply({ tid: 2, rc: 3, message: '' });
  assert.deepEqual(warnings, [['Thread 2 could not be made current; thread 3 is.', 'Switch thread']]);
});
