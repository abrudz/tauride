const test = require('ava');
const { tfw } = require('./_utils');

tfw.init({ src: 'se', interpreter: true });

const fields = (c) => c.execute(() => [...I.sb_right.children]
  .filter((e) => !e.hidden).map((e) => e.textContent));

// Where the field before the cursor position starts, and the room that the position has and needs,
// after each of the given positions: line, number of lines, column.
const placesAt = (c, positions) => c.execute((list) => list.map(([line, lines, column]) => {
  D.ide.setCursorPosition({ lineNumber: line, column }, lines);
  const text = document.createRange();
  text.selectNodeContents(I.sb_cp);
  const { paddingLeft, paddingRight } = getComputedStyle(I.sb_cp);
  return {
    left: I.sb_ml.getBoundingClientRect().left,
    room: I.sb_cp.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight),
    needed: text.getBoundingClientRect().width,
  };
}), positions);

test('the status fields have no spaces', async (t) => {
  const c = t.context.app.client;
  await c.execute(() => { D.prf.sbar(1); D.prf.showCCGC(1); });
  await c.execute(() => D.ide.exec(['      ⎕IO'], 0));
  await c.waitUntil(
    async () => (await fields(c)).some((x) => /^⎕IO: *\d$/.test(x)),
    { timeout: 10000, timeoutMsg: 'the interpreter did not report its status' },
  );
  const texts = await fields(c);
  t.is(texts.length, 9);
  t.deepEqual(texts.filter((x) => /\s/.test(x)), []);
});

test('the cursor position has room for three digits in each number, and no more', async (t) => {
  const c = t.context.app.client;
  const [{ room, needed }] = await placesAt(c, [[1000, 999, 1000]]);
  t.true(Math.abs(room - needed) < 1.5, `${room}px of room for ${needed}px of text`);
});

// Positions can differ by a fraction of a pixel, as widths are rounded.
const samePlaces = (t, places) => places.forEach(({ left }) => {
  t.true(Math.abs(left - places[0].left) < 0.5, `${left}px, not ${places[0].left}px`);
});
test('the other status fields keep their places up to line 999', async (t) => {
  const c = t.context.app.client;
  const places = await placesAt(c, [[1, 1, 1], [10, 10, 7], [100, 100, 7], [999, 999, 1000]]);
  samePlaces(t, places);
});

test('the other status fields keep their places after a window with more lines', async (t) => {
  const c = t.context.app.client;
  const places = await placesAt(c, [[12345, 12345, 1], [2, 4, 1], [12345, 12345, 1000]]);
  samePlaces(t, places);
});

// Opens an editor on a new function, and resolves its token.
const openEditor = async (c, name) => {
  await c.waitUntil(() => c.execute(() => D.ide.promptType === 1 && D.ide.quiescent()));
  await c.execute((n) => D.ide.exec([`      )ED ${n}`], 0), name);
  let token;
  await c.waitUntil(async () => {
    token = await c.execute((n) => Object.keys(D.ide.wins)
      .find((k) => D.ide.wins[k].name === n && D.ide.wins[k].me.hasTextFocus()), name);
    return token;
  }, { timeout: 10000, timeoutMsg: `the editor on ${name} does not have the focus` });
  return token;
};

// The position shown, and that of the cursor in the given pane.
const positions = (c, token) => c.execute((k) => {
  const { me } = D.ide.wins[k];
  const { lineNumber, column } = me.getPosition();
  return {
    shown: I.sb_cp.textContent,
    actual: `Pos:${lineNumber - 1}/${me.getModel().getLineCount()},${column - 1}`,
  };
}, token);

test('the cursor position is that of the pane that has the focus, also if its cursor has not moved', async (t) => {
  const c = t.context.app.client;
  const token = await openEditor(c, 'posFocus');
  // The editor takes the focus again when it has formatted its text.
  await c.waitUntil(() => c.execute((x) => !D.ide.wins[x].firstOpen, token), { timeout: 10000 });
  for (const k of ['0', token, '0', token]) {
    // As a click at the place of the cursor does.
    await c.waitUntil(() => c.execute((x) => {
      const { me } = D.ide.wins[x];
      if (!me.hasTextFocus()) me.focus();
      return me.hasTextFocus();
    }, k), { timeout: 10000, timeoutMsg: 'the pane does not get the focus' });
    let seen;
    await c.waitUntil(async () => {
      seen = await positions(c, k);
      return seen.shown === seen.actual;
    }, { timeout: 5000 }).catch(() => {});
    t.is(seen.shown, seen.actual);
  }
});

test('the cursor position stays that of the editor while the Session shows output', async (t) => {
  const c = t.context.app.client;
  const token = await openEditor(c, 'posOutput');
  await c.waitUntil(() => c.execute(() => D.ide.promptType === 1 && D.ide.quiescent()));
  await c.execute(() => D.ide.exec(["      ⌽'tuptuo'"], 0));
  await c.waitUntil(
    () => c.execute(() => D.ide.promptType === 1 && D.ide.quiescent()
      && D.ide.wins[0].me.getModel().getLinesContent().includes('output')),
    { timeout: 10000, timeoutMsg: 'the output did not appear' },
  );
  t.true(await c.execute((k) => D.ide.wins[k].me.hasTextFocus(), token));
  const { shown, actual } = await positions(c, token);
  t.is(shown, actual);
});
