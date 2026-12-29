const test = require('ava');
const { tfw } = require('./_utils');

tfw.init({ src: 'se', interpreter: true });

const token = 10379;
const EDITOR = {
  stop: '.breakpoint', trace: '.tracepoint', monitor: '.monitorpoint', several: '.breakpoint.tracepoint',
};
const CHANGED = { change: '.sessionmargin.modified' };
const openEditor = async (c) => {
  await c.execute((id) => {
    D.prf.breakPts(1);
    D.ide.handlers.OpenWindow({
      token: id,
      name: 'markSize',
      text: ['markSize', '1', '2', '3', '4'],
      entityType: 1,
      currentRow: 0,
      stop: [1, 4],
      trace: [2, 4],
      monitor: [3],
    });
  }, token);
  await c.waitUntil(
    () => c.execute((id) => !!D.ide.wins[id]?.me?.getDomNode(), token),
    { timeout: 10000, timeoutMsg: 'the editor did not open' },
  );
};
const show = (c, id, marks) => c.waitUntil(
  () => c.execute((win, selectors) => {
    const node = D.ide.wins[win].me.getDomNode();
    return selectors.every((s) => node.querySelector(s));
  }, id, Object.values(marks)),
  { timeout: 10000, timeoutMsg: 'the marks did not show' },
);
const ready = (c) => c.waitUntil(
  () => c.execute(() => D.ide.promptReceived && D.ide.promptType === 1
    && !D.ide.pending.length && D.ide.quiescent()),
  { timeout: 10000, timeoutMsg: 'the Session is not at a prompt' },
);
// Runs a line that gives several lines of output, which form a group, and changes that line.
const useSession = async (c) => {
  await ready(c);
  await c.execute(() => { D.ide.exec(['      ⍪⍳4'], 0); });
  await show(c, 0, { start: '.group_start', middle: '.group_middle', end: '.group_end' });
  await ready(c); // the prompt discards changes
  await c.execute(() => {
    const { me } = D.ide.wins[0];
    const lineNumber = me.getModel().getLinesContent().lastIndexOf('      ⍪⍳4') + 1;
    me.executeEdits('test', [{ range: new monaco.Range(lineNumber, 1, lineNumber, 1), text: ' ' }]);
  });
  await show(c, 0, CHANGED);
};

// The font size of the window, and of each mark the font size or, for one that is drawn, the
// width, and the width of its outline.
const sizes = (c, id, marks, zoom) => c.execute((win, selectors, z) => {
  D.prf.zoom(z);
  const { me } = D.ide.wins[win];
  me.layout({ width: 700, height: 400 });
  me.render(true);
  const node = me.getDomNode();
  return {
    font: me.getOption(monaco.editor.EditorOption.fontSize),
    marks: selectors.map((s) => {
      const css = getComputedStyle(node.querySelector(s), '::before');
      const drawn = css.content === '""';
      return [parseFloat(drawn ? css.width : css.fontSize), parseFloat(css.borderTopWidth)];
    }),
  };
}, id, Object.values(marks), zoom);
const scale = async (t, id, marks) => {
  const c = t.context.app.client;
  const normal = await sizes(c, id, marks, 0);
  for (const zoom of [-5, 5, 10]) {
    const at = await sizes(c, id, marks, zoom);
    t.not(at.font, normal.font);
    Object.keys(marks).forEach((name, i) => ['size', 'outline'].forEach((what, j) => {
      const expected = (normal.marks[i][j] * at.font) / normal.font;
      const actual = at.marks[i][j];
      // WebKit rounds font sizes to whole pixels.
      t.true(Math.abs(actual - expected) <= 1, `${what} of ${name} is ${actual}px, not ${expected}px, with a font of ${at.font}px`);
    }));
  }
};
// The part of its area that the drawing of a mark covers, when it is small and when it is large.
const coverage = (c, id, selector) => c.execute(async (win, s) => {
  const mark = D.ide.wins[win].me.getDomNode().querySelector(s);
  const url = /^url\("(data:.*)"\)$/.exec(getComputedStyle(mark, '::before').backgroundImage);
  if (!url) return null;
  const image = new Image();
  image.src = url[1].replace(/\\(.)/g, '$1');
  await image.decode();
  return [40, 320].map((size) => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0, size, size);
    const { data } = context.getImageData(0, 0, size, size);
    let dark = 0;
    for (let i = 0; i < data.length; i += 4) dark += (data[i + 3] * (255 - data[i])) / 65025;
    return dark / (size * size);
  });
}, id, selector);
const linesScale = async (t, id, selector) => {
  const covered = await coverage(t.context.app.client, id, selector);
  t.truthy(covered, `${selector} is not drawn`);
  const [small, large] = covered;
  t.true(small > 0.01, `${selector} covers ${small}`);
  t.true(Math.abs(large / small - 1) < 0.2, `${selector} covers ${small} when small and ${large} when large`);
};

test('stop, trace and monitor points scale with the font size', async (t) => {
  const c = t.context.app.client;
  await openEditor(c);
  await show(c, token, EDITOR);
  await scale(t, token, EDITOR);
});

test('the lines of a monitor point scale with its size', async (t) => {
  const c = t.context.app.client;
  await openEditor(c);
  await show(c, token, EDITOR);
  await linesScale(t, token, EDITOR.monitor);
});

test('the mark of a changed line in the Session is a disc that scales with the font size', async (t) => {
  const c = t.context.app.client;
  await useSession(c);
  const [radius, width, height, font] = await c.execute((s) => {
    const { me } = D.ide.wins[0];
    const css = getComputedStyle(me.getDomNode().querySelector(s), '::before');
    return [css.borderTopLeftRadius, parseFloat(css.width), parseFloat(css.height),
      me.getOption(monaco.editor.EditorOption.fontSize)];
  }, CHANGED.change);
  t.is(radius, '50%');
  t.is(width, height);
  t.true(width > font / 6, `${width}px with a font of ${font}px`);
  await scale(t, 0, CHANGED);
});

test('the lines beside a group in the Session scale with the font size', async (t) => {
  const c = t.context.app.client;
  await useSession(c);
  for (const part of ['start', 'middle', 'end']) await linesScale(t, 0, `.group_${part}`);
});
