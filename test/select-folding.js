const test = require('ava');
const { tfw, click, parkPointer } = require('./_utils');

tfw.init({ src: 'se', interpreter: true });

const token = 10301;
const expected = [[1, 10], [2, 7], [3, 6], [4, 6], [8, 10]];

async function foldingState(client) {
  return client.execute(async (id) => {
    const editor = D.ide.wins[id]?.me;
    const controller = editor?.getContribution('editor.contrib.folding');
    const model = await controller?.getFoldingModel();
    if (!model) return [];
    const { regions } = model;
    return Array.from({ length: regions.length }, (_, i) => [
      regions.getStartLineNumber(i), regions.getEndLineNumber(i), regions.isCollapsed(i),
    ]);
  }, token);
}

for (const tracer of [false, true]) {
  test(`Monaco folds nested Select blocks in ${tracer ? 'tracer' : 'editor'}`, async (t) => {
    const c = t.context.app.client;
    await c.execute((id, isTracer) => {
      D.prf.floating(0);
      D.prf.indentOnOpen(0);
      D.prf.fold(1);
      D.ide.handlers.OpenWindow({
        token: id,
        debugger: isTracer,
        name: 'selectFolding',
        text: [':Select x', ':Case 1', '  :Select y', '  :Case 2', '    a←2',
          '  :EndSelect', '  a←1', ':Else', 'a←0', ':EndSelect'],
        entityType: 1,
        currentRow: 0,
        stop: [],
        trace: [],
        monitor: [],
      });
    }, token, tracer);
    await c.waitUntil(
      async () => c.execute((id) => !!D.ide.wins[id]?.me, token),
      { timeout: 10000, timeoutMsg: 'Select editor did not initialize' },
    );
    await c.execute((id) => D.ide.wins[id].me.layout({ width: 700, height: 400 }), token);
    t.is(await c.execute((id) => !!D.ide.wins[id].tc, token), tracer);
    await c.waitUntil(async () => {
      const ranges = await foldingState(c);
      return JSON.stringify(ranges.map((r) => r.slice(0, 2))) === JSON.stringify(expected);
    }, { timeout: 10000, timeoutMsg: 'Monaco did not retain outer and branch Select ranges' });
    t.deepEqual((await foldingState(c)).map((r) => r.slice(0, 2)), expected);

    await c.execute(async (id) => {
      const editor = D.ide.wins[id].me;
      editor.setPosition({ lineNumber: 3, column: 1 });
      await editor.getAction('editor.fold').run();
    }, token);
    await c.waitUntil(async () => (await foldingState(c)).find((r) => r[0] === 3)?.[2] === true);
    await c.execute(async (id) => {
      const editor = D.ide.wins[id].me;
      editor.setPosition({ lineNumber: 1, column: 1 });
      await editor.getAction('editor.fold').run();
    }, token);
    await c.waitUntil(async () => (await foldingState(c)).find((r) => r[0] === 1)?.[2] === true);
    await c.execute(async (id) => {
      const editor = D.ide.wins[id].me;
      editor.setPosition({ lineNumber: 1, column: 1 });
      await editor.getAction('editor.unfold').run();
    }, token);
    await c.waitUntil(async () => {
      const ranges = await foldingState(c);
      return ranges.find((r) => r[0] === 1)?.[2] === false
        && ranges.find((r) => r[0] === 3)?.[2] === true;
    }, { timeout: 10000, timeoutMsg: 'Unfolding outer Select lost the inner collapsed state' });

    await c.execute(async (id) => D.ide.wins[id].me.getAction('editor.foldAll').run(), token);
    await c.waitUntil(async () => {
      const ranges = await foldingState(c);
      return ranges.length === expected.length && ranges.every((r) => r[2] === true);
    });
    await c.execute(async (id) => D.ide.wins[id].me.getAction('editor.unfoldAll').run(), token);
    await c.waitUntil(async () => {
      const ranges = await foldingState(c);
      return ranges.length === expected.length && ranges.every((r) => r[2] === false);
    });

    if (tracer) {
      await c.execute(async (id) => D.ide.wins[id].me.getAction('editor.foldAll').run(), token);
      await c.waitUntil(async () => {
        const ranges = await foldingState(c);
        return ranges.length === expected.length && ranges.every((r) => r[2] === true);
      });
      await c.execute((id) => D.ide.handlers.SetHighlightLine({
        win: id, line: 4, end_line: 4, start_col: 0, end_col: 0,
      }), token);
      await c.waitUntil(async () => {
        const ranges = await foldingState(c);
        return [1, 2, 3, 4].every((line) => ranges.find((r) => r[0] === line)?.[2] === false);
      }, { timeout: 10000, timeoutMsg: 'Trace highlight did not reveal its folded Select ancestors' });
      t.is(
        await c.execute((id) => D.ide.wins[id].hlDecorations[0].range.startLineNumber, token),
        5,
      );
    }
  });
}

// Opens a function with a block from line 2 to 4 (of the text, from 1).
const openBlock = async (c) => {
  // Room for the lines at the largest font size.
  if (c.zf) await c.page.setViewportSize({ width: 1200, height: 900 });
  else await c.setWindowSize(1200, 900);
  await parkPointer(c); // the tooltip of the language bar would cover the editor
  await c.execute((id) => {
    D.prf.floating(0);
    D.prf.indentOnOpen(0);
    D.prf.fold(1);
    D.ide.handlers.OpenWindow({
      token: id, name: 'foldIcons', text: ['foldIcons', ':If 1', '1', ':EndIf'], entityType: 1, currentRow: 0, stop: [], trace: [], monitor: [],
    });
  }, token);
};
// Sets the font size. The result has it, the size of the arrow, and the place between the number
// of line 2 and its text.
const iconAt = async (c, zoom) => {
  const read = () => c.execute((id, z) => {
    if (D.prf.zoom() !== z) D.prf.zoom(z);
    const me = D.ide.wins[id]?.me;
    if (!me) return null;
    me.render(true);
    const node = me.getDomNode();
    const number = [...node.querySelectorAll('.margin-view-overlays .line-numbers')].find((x) => /1/.test(x.textContent));
    if (!number) return null;
    const icon = number.parentElement.querySelector('.codicon[class*="codicon-folding-"]');
    const { top, right, height } = number.getBoundingClientRect();
    return {
      font: me.getOption(monaco.editor.EditorOption.fontSize),
      // The arrow is 10/16 of the width of its character.
      arrow: icon && (parseFloat(getComputedStyle(icon, '::before').width) * 10) / 16,
      left: right,
      width: node.getBoundingClientRect().left + me.getLayoutInfo().contentLeft - right,
      y: top + height / 2,
    };
  }, token, zoom);
  // The rest of the page takes its new size in steps, each of which moves the editor.
  let last;
  let same = 0;
  await c.waitUntil(async () => {
    const before = last;
    last = await read();
    same = last && JSON.stringify(last) === JSON.stringify(before) ? same + 1 : 0;
    return same === 4;
  }, { timeout: 10000, interval: 100, timeoutMsg: `the editor kept moving at zoom ${zoom}` });
  return last;
};

test('fold icons fit their column, which is as wide as the font size but at least 16px', async (t) => {
  const c = t.context.app.client;
  await openBlock(c);
  await c.waitUntil(async () => (await iconAt(c, 0)).arrow, { timeout: 10000, timeoutMsg: 'no fold icon' });
  for (const zoom of [0, -10, -5, 5, 8, 12]) {
    const { font, arrow, width } = await iconAt(c, zoom);
    t.true(Math.abs(width - Math.max(font, 16)) <= 1, `the column is ${width}px wide with a font of ${font}px`);
    t.true(arrow <= width && arrow > font / 2, `the arrow is ${arrow}px wide in ${width}px with a font of ${font}px`);
  }
  const { width } = await iconAt(c, 12);
  await c.execute(() => D.prf.fold(0));
  t.true((await iconAt(c, 12)).width < width, 'the column for the icons goes when folding is off');
});

test('a click at either side of the column for fold icons closes and opens the block', async (t) => {
  const c = t.context.app.client;
  await openBlock(c);
  for (const zoom of [0, -10, 12]) {
    for (const closed of [true, false]) {
      await c.waitUntil(async () => (await iconAt(c, zoom)).arrow, { timeout: 10000, timeoutMsg: 'no fold icon' });
      const { left, width, y } = await iconAt(c, zoom);
      await click(c, { x: closed ? left + 1 : left + width - 2, y });
      await c.waitUntil(
        async () => (await foldingState(c)).some(([, , collapsed]) => collapsed === closed),
        { timeout: 5000, timeoutMsg: `the block did not ${closed ? 'close' : 'open'} at zoom ${zoom}` },
      );
    }
  }
  t.pass();
});
