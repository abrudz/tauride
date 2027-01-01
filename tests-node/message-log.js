const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const load = () => {
  const D = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/message_log.js'), 'utf8'), { D, Date });
  return D.messageLog;
};
const texts = (log) => Array.from(log.get(), (x) => x.replace(/^\d+ /, ''));

test('the message log keeps the latest hundred messages in order', () => {
  const log = load();
  for (let i = 0; i < 250; i++) log.add(`send ${i}`);
  assert.deepEqual(texts(log), Array.from({ length: 100 }, (_, i) => `send ${150 + i}`));
});

test('an entry of the message log starts with a time and shortens a long message', () => {
  const log = load();
  log.add(`recv ${'x'.repeat(5000)}`);
  assert.match(log.get()[0], /^\d+ recv x+\.\.\.$/);
  assert.equal(texts(log)[0].length, 1005);
});

test('a listener gets the messages to come until it is removed, also after the log is cleared', () => {
  const log = load();
  const heard = [];
  const listener = (x) => heard.push(x.replace(/^\d+ /, ''));
  log.add('send 1');
  log.listen(listener);
  log.add('send 2');
  log.clear();
  assert.equal(log.get().length, 0);
  log.add('send 3');
  log.unlisten(listener);
  log.add('send 4');
  assert.deepEqual(heard, ['send 2', 'send 3']);
  assert.deepEqual(texts(log), ['send 3', 'send 4']);
});
