// npm run test:unit
// The names of messages in the filter of the protocol log (src/log_messages.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { messages, sorted, parse } = require('../src/log_messages');

const src = path.join(__dirname, '../src');
const code = fs.readdirSync(src).filter((x) => x.endsWith('.js'))
  .map((x) => fs.readFileSync(path.join(src, x), 'utf8'));
const found = (text, pattern) => [...text.matchAll(pattern)].map((m) => m[1]);

test('the filter has every message that Ride sends', () => {
  const sent = [...new Set(code.flatMap((x) => found(x, /\bsend\('([A-Z]\w+)'/g)))];
  assert.ok(sent.length > 30, `${sent.length} names found`);
  assert.deepEqual(sent.filter((x) => !messages.send.includes(x)), []);
});

test('the filter has every message that Ride handles', () => {
  const ide = fs.readFileSync(path.join(src, 'ide.js'), 'utf8');
  const handled = found(ide.slice(ide.indexOf('ide.handlers = {')), /^ {4}([A-Z]\w+)\(/gm);
  assert.ok(handled.length > 25, `${handled.length} names found`);
  assert.deepEqual(handled.filter((x) => !messages.recv.includes(x)), []);
});

test('the names are in alphabetical order, except that UnknownCommand is last', () => {
  assert.deepEqual(sorted(['Zed', 'UnknownCommand', 'Edit', 'Zed']), ['Edit', 'Zed', 'UnknownCommand']);
  Object.values(messages).forEach((x) => assert.deepEqual(x, sorted(x)));
});

test('an entry tells its direction and the name of its message', () => {
  assert.deepEqual(parse('12 send ["Execute",{"trace":0,"text":"recv [\\"Edit\\"]\\n"}]'), { kind: 'send', name: 'Execute' });
  assert.deepEqual(parse('12 recv ["AppendSessionOutput",{"result":"send'), { kind: 'recv', name: 'AppendSessionOutput' });
  assert.deepEqual(parse('12 recv UsingProtocol=2'), { kind: 'recv', name: 'UsingProtocol' });
});

test('a remark in the log has no direction', () => {
  assert.deepEqual(parse('12 interpreter disconnected'), { kind: undefined, name: undefined });
});
