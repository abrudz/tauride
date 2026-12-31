const test = require('ava');
const { tfw, clickAt, setFieldValue } = require('./_utils');
const { tauriOnly } = require('./_target');

const tauriTest = tauriOnly(test, 'helper windows');
// On Windows, Find opens the Find bar of WebView2, which is not part of the page.
const findTest = process.platform === 'win32' ? test.skip : tauriTest;

tfw.init({ src: 'se', interpreter: true });

const TIMEOUT = 10000;

async function openLog(c) {
  const handles = await c.getWindowHandles();
  await c.execute(() => D.commands.LOG());
  await c.waitUntil(
    async () => (await c.getWindowHandles()).length > handles.length,
    { timeout: TIMEOUT, timeoutMsg: 'the log did not open' },
  );
  const log = (await c.getWindowHandles()).find((x) => !handles.includes(x));
  await c.switchToWindow(log);
  await c.waitUntil(
    () => c.execute(() => !!document.querySelector('textarea[readonly]')?.value),
    { timeout: TIMEOUT, timeoutMsg: 'the log is empty' },
  );
  return log;
}
const text = (c) => c.execute(() => document.querySelector('textarea[readonly]').value);
const shows = (c, x) => c.waitUntil(
  async () => (await text(c)).includes(x),
  { timeout: TIMEOUT, timeoutMsg: `the log does not show ${x}` },
);
// Runs expressions in the Session, waits for the answer, and goes back to the log's window.
async function run(c, main, log, expressions) {
  await c.switchToWindow(main);
  await c.waitUntil(() => c.execute(() => D.ide.promptType === 1 && !D.ide.pending.length));
  await c.execute((x) => D.ide.exec(x, 0), expressions);
  await c.waitUntil(() => c.execute((x) => D.ide.promptType === 1 && !D.ide.pending.length
    && D.ide.wins[0].me.getValue().includes(x), expressions.at(-1)));
  await c.switchToWindow(log);
}
const click = async (c, label) => {
  const found = await c.execute((name) => {
    const item = [...document.querySelectorAll('button, label')]
      .find((x) => (x.getAttribute('aria-label') || x.textContent.trim()) === name && !x.querySelector('[type=search]'));
    if (item) item.click();
    return !!item;
  }, label);
  if (!found) throw new Error(`there is no ${label}`);
};
// Clicks the check mark of a message, or of a direction if there is no message.
const tick = async (c, direction, message) => {
  const found = await c.execute((kind, name) => {
    const group = document.querySelector(`[role=group][aria-label=${kind}]`);
    const item = group && [...group.querySelectorAll('label')].find((x) => x.textContent === (name || kind));
    if (item) item.click();
    return !!item;
  }, direction, message);
  if (!found) throw new Error(`there is no check mark for ${direction} ${message || ''}`);
};
const ticked = (c, label) => c.execute((name) => [...document.querySelectorAll('label')]
  .find((x) => x.textContent.trim() === name).querySelector('input').checked, label);
const scroll = (c) => c.execute(() => {
  const { scrollTop, scrollHeight, clientHeight } = document.querySelector('textarea[readonly]');
  return { top: scrollTop, below: scrollHeight - clientHeight - scrollTop };
});
const atEnd = (c, message) => c.waitUntil(
  async () => (await scroll(c)).below < 3,
  { timeout: TIMEOUT, timeoutMsg: message },
);
const many = (n, from = 0) => Array.from({ length: n }, (_, i) => `100+${from + i}`);

tauriTest('Filter leaves out the messages that are not ticked, before and after', async (t) => {
  const c = t.context.app.client;
  const main = await c.getWindowHandle();
  const log = await openLog(c);
  await run(c, main, log, ['11+11']);
  await shows(c, 'send ["Execute"');
  await click(c, 'Filter');
  await tick(c, 'send', 'Execute');
  t.notRegex(await text(c), /send \["Execute"/);
  t.regex(await text(c), /send \["/, 'the other messages are there');
  await run(c, main, log, ['12+12']);
  await shows(c, '24\\n');
  t.notRegex(await text(c), /send \["Execute"/);
  await tick(c, 'send', 'Execute');
  t.regex(await text(c), /send \["Execute",.*11\+11[^]*send \["Execute",.*12\+12/);
});

tauriTest('the check mark of a direction ticks and unticks all its messages', async (t) => {
  const c = t.context.app.client;
  await openLog(c);
  const state = () => c.execute(() => {
    const [all, ...rest] = document.querySelectorAll('[role=group][aria-label=recv] input');
    return {
      all: all.checked,
      some: all.indeterminate,
      on: rest.filter((x) => x.checked).length,
      of: rest.length,
    };
  });
  await click(c, 'Filter');
  await tick(c, 'recv');
  const none = await state();
  t.deepEqual([none.all, none.some, none.on], [false, false, 0]);
  t.true(none.of > 30);
  t.notRegex(await text(c), /\d+ recv /);
  t.regex(await text(c), /\d+ send /);
  await tick(c, 'recv', 'ReplyIdentify');
  const one = await state();
  t.deepEqual([one.all, one.some, one.on], [false, true, 1]);
  await tick(c, 'recv');
  const every = await state();
  t.deepEqual([every.all, every.some, every.on], [true, false, every.of]);
  t.regex(await text(c), /\d+ recv /);
});

tauriTest('send and recv stay in view while the list of the filter scrolls', async (t) => {
  const c = t.context.app.client;
  await openLog(c);
  await click(c, 'Filter');
  // Where the list shows each of the two, in pixels from its top and from its bottom.
  const headings = (end) => c.execute((toEnd) => {
    const list = document.getElementById('log_filter');
    list.scrollTop = toEnd ? list.scrollHeight : 0;
    const top = list.getBoundingClientRect().top + list.clientTop;
    return ['send', 'recv'].map((kind) => {
      const label = list.querySelector(`[role=group][aria-label=${kind}] label`);
      const box = label.getBoundingClientRect();
      return {
        above: Math.round(box.top - top),
        below: Math.round(top + list.clientHeight - box.bottom),
        height: Math.round(box.height),
        seen: label.contains(document.elementFromPoint(box.left + 20, box.top + box.height / 2)),
      };
    });
  }, end);
  const [send, recv] = await headings(false);
  t.deepEqual([send.above, send.seen], [0, true]);
  t.deepEqual([recv.below, recv.seen], [0, true]);
  const [sendAtEnd, recvAtEnd] = await headings(true);
  t.deepEqual([sendAtEnd.above, sendAtEnd.seen], [0, true]);
  t.deepEqual([recvAtEnd.above, recvAtEnd.seen], [sendAtEnd.height, true]);
});

tauriTest('Clear removes the messages so far, also for a log that is opened later', async (t) => {
  const c = t.context.app.client;
  const main = await c.getWindowHandle();
  const log = await openLog(c);
  await run(c, main, log, ['21+21']);
  await shows(c, '42\\n');
  await click(c, 'Clear');
  // A message that comes after the click can be in the log already.
  t.notRegex(await text(c), /21\+21/);
  await run(c, main, log, ['22+22']);
  await shows(c, '44\\n');
  t.notRegex(await text(c), /21\+21/);
  await c.closeWindow();
  await c.switchToWindow(main);
  await openLog(c);
  t.regex(await text(c), /22\+22/);
  t.notRegex(await text(c), /21\+21/);
});

tauriTest('Auto-scroll shows each new message, and can be turned off', async (t) => {
  const c = t.context.app.client;
  const main = await c.getWindowHandle();
  const log = await openLog(c);
  t.true(await ticked(c, 'Auto-scroll'));
  await run(c, main, log, many(20));
  await shows(c, '119\\n');
  t.true((await scroll(c)).top > 100, 'the messages do not fit');
  await atEnd(c, 'the log did not scroll to the newest message');
  await click(c, 'Auto-scroll');
  const { top } = await scroll(c);
  await run(c, main, log, many(5, 50));
  await shows(c, '154\\n');
  t.is((await scroll(c)).top, top);
  await click(c, 'Auto-scroll');
  await atEnd(c, 'ticking Auto-scroll did not go to the newest message');
});

for (const [action, act] of [
  ['scrolling up', (field) => { field.scrollTop -= 60; }],
  ['selecting text', (field) => { field.focus(); field.setSelectionRange(field.value.length - 9, field.value.length - 4); }],
]) {
  tauriTest(`${action} in the log turns Auto-scroll off`, async (t) => {
    const c = t.context.app.client;
    const main = await c.getWindowHandle();
    const log = await openLog(c);
    await run(c, main, log, many(20));
    await shows(c, '119\\n');
    await atEnd(c, 'the log did not scroll to the newest message');
    await c.execute(`(${act})(document.querySelector('textarea[readonly]'))`);
    await c.waitUntil(async () => !(await ticked(c, 'Auto-scroll')), { timeout: TIMEOUT, timeoutMsg: 'Auto-scroll is still on' });
    const { top } = await scroll(c);
    await run(c, main, log, many(5, 50));
    await shows(c, '154\\n');
    t.is((await scroll(c)).top, top);
  });
}

tauriTest('scrolling up just after the log went to its end turns Auto-scroll off', async (t) => {
  const c = t.context.app.client;
  const main = await c.getWindowHandle();
  const log = await openLog(c);
  await run(c, main, log, many(20));
  await shows(c, '119\\n');
  await click(c, 'Auto-scroll');
  await c.execute(() => { document.querySelector('textarea[readonly]').scrollTop = 0; });
  await c.pause(200); // the log hears of a scroll a frame later
  await c.execute(() => {
    document.getElementById('log_auto_scroll').click();
    document.querySelector('textarea[readonly]').scrollTop -= 60;
  });
  await c.waitUntil(async () => !(await ticked(c, 'Auto-scroll')), { timeout: TIMEOUT, timeoutMsg: 'Auto-scroll is still on' });
  t.pass();
});

tauriTest('Wrap keeps the message at the top in view, on and off', async (t) => {
  const c = t.context.app.client;
  const main = await c.getWindowHandle();
  const log = await openLog(c);
  await run(c, main, log, many(20));
  await shows(c, '119\\n');
  await click(c, 'Auto-scroll');
  const { top } = await c.execute(() => {
    const field = document.querySelector('textarea[readonly]');
    const lines = field.value.split('\n');
    const line = lines.findIndex((x) => x.includes('110\\n'));
    field.scrollTop = Math.ceil((line * field.scrollHeight) / lines.length);
    return { top: field.scrollTop };
  });
  t.true(top > 100, 'the messages do not fit');
  await click(c, 'Wrap');
  await click(c, 'Wrap');
  const now = (await scroll(c)).top;
  t.true(Math.abs(now - top) < 5, `the log was at ${top}px and is at ${now}px`);
});

const LONG = `⍴'${'abcdefghi '.repeat(40)}NEEDLE${' jihgfedcba'.repeat(5)}'`;
const sideways = (c) => c.execute(() => {
  const field = document.querySelector('textarea[readonly]');
  return field.scrollWidth - field.clientWidth;
});

tauriTest('Wrap shows long messages whole', async (t) => {
  const c = t.context.app.client;
  const main = await c.getWindowHandle();
  const log = await openLog(c);
  await run(c, main, log, [LONG]);
  await shows(c, 'NEEDLE');
  t.true(await sideways(c) > 100);
  t.false(await ticked(c, 'Wrap'));
  await click(c, 'Wrap');
  t.is(await sideways(c), 0);
});

findTest('Find marks a match in a wrapped message where it is', async (t) => {
  const c = t.context.app.client;
  const main = await c.getWindowHandle();
  const log = await openLog(c);
  await run(c, main, log, [LONG]);
  await shows(c, 'NEEDLE');
  await click(c, 'Wrap');
  await click(c, 'Find');
  await setFieldValue(c, await c.$('input[type=search]'), 'NEEDLE');
  const mark = await c.execute(() => {
    const box = document.querySelector('[data-diagnostic-current-match]').getBoundingClientRect();
    return { x: box.x, y: box.y + box.height / 2, width: box.width };
  });
  t.true(mark.width > 20 && mark.width < 100, `the mark is ${mark.width}px wide`);
  // The mark is where the match is if a click at each end of it puts the cursor there.
  const clicked = async (x) => {
    await clickAt(c, Math.round(x), Math.round(mark.y));
    return c.execute(() => {
      const field = document.querySelector('textarea[readonly]');
      return field.selectionStart - field.value.indexOf('NEEDLE');
    });
  };
  t.deepEqual([await clicked(mark.x + 1), await clicked(mark.x + mark.width - 1)], [0, 6]);
});

tauriTest('a log that is opened again has the same Filter, Auto-scroll and Wrap', async (t) => {
  const c = t.context.app.client;
  const main = await c.getWindowHandle();
  await openLog(c);
  await click(c, 'Filter');
  await tick(c, 'send', 'Subscribe');
  await click(c, 'Auto-scroll');
  await click(c, 'Wrap');
  await c.closeWindow();
  await c.switchToWindow(main);
  await openLog(c);
  t.false(await ticked(c, 'Subscribe'));
  t.true(await ticked(c, 'Execute'));
  t.false(await ticked(c, 'Auto-scroll'));
  t.true(await ticked(c, 'Wrap'));
});
