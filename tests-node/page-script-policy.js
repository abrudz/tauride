// Markup built from interpreter text must not be able to run script, so every
// page of Ride's own forbids inline script and therefore carries none of its own.
// html_frame.html holds the interpreter's HTML instead and has rules of its own.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const pages = fs.readdirSync(root).filter((f) => f.endsWith('.html'));
const FRAME = 'html_frame.html';
const read = (page) => fs.readFileSync(path.join(root, page), 'utf8').replace(/<!--[\s\S]*?-->/g, '');

test('every page is checked', () => {
  assert.deepEqual(pages.sort(), ['about.html', 'dialog.html', 'empty.html', FRAME, 'index.html', 'log.html', 'status.html']);
});

const policyOf = (page) => {
  const policy = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(read(page));
  assert.ok(policy, 'the page states a policy');
  return Object.fromEntries(policy[1].split(';').map((d) => d.trim().split(/\s+/)).map(([d, ...s]) => [d, s]));
};

pages.filter((page) => page !== FRAME).forEach((page) => {
  test(`${page} allows scripts from its own origin only`, () => {
    const { 'frame-src': frames, ...policy } = policyOf(page);
    assert.deepEqual(policy, { 'script-src': ["'self'"] });
    // index.html frames web pages, its own and copies of them, but not the native bridges.
    assert.deepEqual(frames, page === 'index.html' ? ["'self'", 'http:', 'https:', 'blob:'] : undefined);
  });

  test(`${page} has no inline script`, () => {
    const html = read(page);
    const inline = (html.match(/<script\b[^>]*>/g) || []).filter((tag) => !/\ssrc=/.test(tag));
    assert.deepEqual(inline, []);
    assert.deepEqual(html.match(/<[^>]*\son[a-z]+\s*=[^>]*>/g) || [], []);
    assert.doesNotMatch(html, /javascript:/i);
  });
});

test('html_frame.html lets the HTML in it reach the web but no other scheme', () => {
  const policy = policyOf(FRAME);
  assert.deepEqual(Object.keys(policy).sort(), ['connect-src', 'default-src']);
  const web = ['http:', 'https:', 'data:', 'blob:'];
  assert.deepEqual(policy['default-src'], [...web, "'unsafe-inline'", "'unsafe-eval'"]);
  // ws: is left out, as Ride's own port is an unencrypted WebSocket.
  assert.deepEqual(policy['connect-src'], [...web, 'wss:']);
});

test('html_frame.html states its policy ahead of its script', () => {
  const html = read(FRAME);
  assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<script'));
});

test('frontend sources build no markup that needs inline script', () => {
  const dir = path.join(root, 'src');
  fs.readdirSync(dir).filter((f) => f.endsWith('.js')).forEach((f) => {
    const source = fs.readFileSync(path.join(dir, f), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(source, /javascript:/i, f);
    assert.doesNotMatch(source, /<[a-z][^>]*\son[a-z]+=/i, f);
  });
});
