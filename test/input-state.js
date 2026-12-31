const test = require('ava');
const { Key } = require('webdriverio');
const { tfw, keys } = require('./_utils');
const { tauriOnly } = require('./_target');

const tauriTest = tauriOnly(test, 'window geometry');
const generalInputTest = tauriOnly(test, 'multi-line input outside the function line editor');

tfw.init({ src: 'se', interpreter: true });

async function display(c) {
  return c.execute(() => {
    const drawn = (e) => {
      const svg = e.querySelector('svg');
      const rect = svg && svg.getBoundingClientRect();
      return !!rect && rect.width > 0 && rect.height > 0;
    };
    return {
      text: document.getElementById('sb_input_state')?.textContent || '',
      prompt: D.ide.wins[0].promptType,
      readOnly: D.ide.wins[0].me.getOption(monaco.editor.EditorOption.readOnly),
      icons: [...document.getElementById('sb_busy_icon').children].filter(drawn).map((e) => e.dataset.name),
    };
  });
}

async function waitPrompt(c, type) {
  await c.waitUntil(
    async () => c.execute((expected) => D.ide.wins[0].promptType === expected, type),
    { timeout: 10000, timeoutMsg: `Interpreter did not enter prompt mode ${type}` },
  );
}

async function execute(c, text) {
  await c.execute((expression) => D.ide.exec([expression], 0), text);
}

async function waitIcons(c) {
  await c.waitUntil(
    async () => c.execute(() => !!document.querySelector('#sb_busy_icon svg')
      && !document.querySelector('#sb_busy_icon .fas:not(svg)')),
    { timeout: 10000, timeoutMsg: 'FontAwesome did not convert the input state icons to SVG' },
  );
}

test('input-state-real-interpreter-busy-ready-text-expression-and-multiline', async (t) => {
  const c = t.context.app.client;
  await waitIcons(c);
  t.deepEqual(await display(c), {
    text: 'Ready', prompt: 1, readOnly: false, icons: ['circle-check'],
  });
  await execute(c, '⎕DL 1');
  await waitPrompt(c, 0);
  t.deepEqual(await display(c), {
    text: 'Busy', prompt: 0, readOnly: true, icons: ['clock'],
  });
  await waitPrompt(c, 1);
  t.is((await display(c)).text, 'Ready');
  t.deepEqual((await display(c)).icons, ['circle-check']);
  await execute(c, 'auditInputText←⍞');
  await waitPrompt(c, 4);
  t.deepEqual(await display(c), {
    text: 'Enter text', prompt: 4, readOnly: false, icons: ['circle-quote-quad'],
  });
  await execute(c, 'hello from input state test');
  await waitPrompt(c, 1);
  await execute(c, 'auditInputValue←⎕');
  await waitPrompt(c, 2);
  t.deepEqual(await display(c), {
    text: 'Enter expression', prompt: 2, readOnly: false, icons: ['circle-quad'],
  });
  await execute(c, '2+2');
  await waitPrompt(c, 1);
  await execute(c, '∇ auditInputFunction');
  await waitPrompt(c, 3);
  t.deepEqual(await display(c), {
    text: 'Multiline input', prompt: 3, readOnly: false, icons: ['circle-ellipsis-vertical'],
  });
  await c.execute(() => D.commands.EMI(D.ide.wins[0].me));
  await waitPrompt(c, 1);
  t.is((await display(c)).text, 'Ready');
});

const lastLines = (c, n) => c.execute((count) => {
  const model = D.ide.wins[0].me.getModel();
  const last = model.getLineCount();
  return Array.from({ length: count }, (_, i) => model.getLineContent(last - count + 1 + i));
}, n);
// Starts multi-line input, types on its next line, leaves it with a command, and runs another line.
// left is what stays in the log.
async function abandon(t, command, left) {
  const c = t.context.app.client;
  await c.execute(() => D.ide.wins[0].focus());
  await execute(c, left[0]);
  await waitPrompt(c, 3);
  const [, number = ''] = left;
  await c.waitUntil(async () => (await lastLines(c, 1))[0].startsWith(number), { timeout: 10000, timeoutMsg: 'no further line' });
  await keys(c, 'abc');
  await c.waitUntil(async () => (await lastLines(c, 1))[0].endsWith('abc'), { timeout: 10000, timeoutMsg: 'nothing was typed' });
  await c.execute((x) => D.commands[x](D.ide.wins[0].me), command);
  await waitPrompt(c, 1);
  await keys(c, '2 3', Key.Enter);
  const expected = [...left, '      2 3', '2 3', '      '];
  await c.waitUntil(
    async () => (await lastLines(c, expected.length)).join('\n') === expected.join('\n'),
    { timeout: 10000 },
  ).catch(() => {}); // the assertion shows what is there
  t.deepEqual(await lastLines(c, expected.length), expected);
}
for (const [name, command] of [['Exit multiline input', 'EMI'], ['Weak interrupt', 'WI']]) {
  test(`${name} in the function line editor leaves an empty input line`, (t) => abandon(t, command, ['      ∇ auditInputFunction', '[1]  ']));
  generalInputTest(`${name} in an unfinished array leaves an empty input line`, (t) => abandon(t, command, ['      [1 2 3']));
}

test('input-state-label-keeps-its-place-when-the-state-changes', async (t) => {
  const c = t.context.app.client;
  await waitIcons(c);
  // Wide enough for every label to be in view.
  const places = await c.execute(() => {
    I.sb.style.right = 'auto';
    I.sb.style.width = '3000px';
    return [1, 0, 2, 3, 4, 5, 99, 1].map((type) => {
      D.ide.handlers.SetPromptType({ type });
      return document.getElementById('sb_input_state').getBoundingClientRect().left;
    });
  });
  t.deepEqual([...new Set(places)], [places[0]]);
});

// What is in view of the status bar for a given width of its own, which stands in for that of the
// window.
const barAt = (c, width, zoom, type) => c.execute((w, z, p) => {
  D.prf.zoom(z);
  D.ide.handlers.SetPromptType({ type: p });
  I.sb.style.right = 'auto';
  I.sb.style.width = `${w}px`;
  const box = (e) => e.getBoundingClientRect();
  const bar = box(I.sb);
  const icon = box(I.sb_busy_icon);
  const label = box(I.sb_input_state);
  const busy = box(I.sb_busy);
  const fields = [...I.sb_right.children].filter((e) => !e.hidden).map(box);
  const result = {
    icon: icon.width > 0 && icon.left >= bar.left && icon.right <= busy.right
      && icon.bottom <= bar.bottom,
    text: label.top < bar.bottom,
    whole: label.right <= busy.right + 1 && label.bottom <= bar.bottom + 1,
    covered: fields.some((f) => f.left < busy.right - 1),
    height: Math.round(bar.height),
    accessible: I.sb_input_state.textContent !== ''
      && !I.sb_input_state.closest('[hidden]') && getComputedStyle(I.sb_input_state).visibility === 'visible',
  };
  I.sb.style.right = ''; I.sb.style.width = '';
  return result;
}, width, zoom, type);

test('input-state-text-is-in-view-in-a-wide-window', async (t) => {
  const c = t.context.app.client;
  await waitIcons(c);
  for (const zoom of [-4, 0, 3, 8]) {
    for (const type of [0, 1, 2, 3, 4, 5]) {
      const { height, ...seen } = await barAt(c, 3000, zoom, type);
      t.deepEqual(seen, {
        icon: true, text: true, whole: true, covered: false, accessible: true,
      }, `zoom ${zoom}, prompt type ${type}`);
      t.true(height > 0);
    }
  }
});

test('input-state-text-leaves-the-view-before-it-covers-another-field', async (t) => {
  const c = t.context.app.client;
  await waitIcons(c);
  for (const zoom of [0, 8]) {
    const wide = await barAt(c, 3000, zoom, 2);
    let hidden = 0;
    // As far as the icon and all fields still fit.
    for (let width = 3000; width > 300; width -= 40) {
      const seen = await barAt(c, width, zoom, 2);
      t.true(seen.icon, `icon at ${width}px, zoom ${zoom}`);
      t.true(seen.accessible);
      t.is(seen.height, wide.height, 'the bar keeps its height');
      if (seen.text) t.true(seen.whole && !seen.covered, `text at ${width}px, zoom ${zoom}`);
      else hidden += 1;
    }
    t.true(hidden > 0, 'the text is out of view in a narrow window');
  }
});

tauriTest('input-state-accessible-current-while-hidden-narrow-layout-and-disconnection', async (t) => {
  const c = t.context.app.client;
  t.is((await display(c)).text, 'Ready');
  t.deepEqual(await c.execute(() => {
    const state = document.getElementById('sb_busy');
    const icon = document.getElementById('sb_busy_icon');
    return {
      role: state.getAttribute('role'),
      live: state.getAttribute('aria-live'),
      atomic: state.getAttribute('aria-atomic'),
      decorative: icon.getAttribute('aria-hidden'),
    };
  }), {
    role: 'status', live: 'polite', atomic: 'true', decorative: 'true',
  });
  await c.execute(() => D.prf.sbar(0));
  await execute(c, 'auditHiddenInput←⎕');
  await waitPrompt(c, 2);
  t.is((await display(c)).text, 'Enter expression');
  t.true(await c.execute(() => I.sb.hidden));
  await c.execute(() => D.prf.sbar(1));
  await c.setWindowSize(320, 600);
  await c.execute(() => D.prf.zoom(8));
  await c.waitUntil(async () => c.execute(() => {
    const bar = I.sb.getBoundingClientRect();
    const state = I.sb_busy.getBoundingClientRect();
    const label = document.getElementById('sb_input_state').getBoundingClientRect();
    return bar.width <= 321 && label.left >= bar.left && label.right <= bar.right + 1
      && state.width > 0 && state.left >= bar.left && state.right <= bar.right + 1
      && state.bottom <= bar.bottom + 1 && state.height <= bar.height + 1;
  }), { timeout: 3000, timeoutMsg: 'Input label overflowed the narrow zoomed status bar' });
  t.is((await display(c)).text, 'Enter expression');
  t.is(await c.execute(() => I.sb_busy.title), 'Enter expression');
  await execute(c, '2+2');
  await waitPrompt(c, 1);
  await c.execute(() => D.ide.handlers.SetPromptType({ type: 5 }));
  t.is((await display(c)).text, 'Awaiting input');
  t.deepEqual((await display(c)).icons, ['circle-question']);
  await c.execute(() => D.ide.handlers.SetPromptType({ type: 99 }));
  t.is((await display(c)).text, 'Input status unknown');
  t.deepEqual((await display(c)).icons, ['circle']);
  await c.execute(() => D.ide.handlers.UnknownCommand({ name: 'Subscribe' }));
  t.is((await display(c)).text, 'Input status unknown');
  await c.execute(() => {
    D.ide.die();
    D.ide.handlers.SetPromptType({ type: 1 });
    D.ide.handlers.Identify({ arch: 'U/64', apiVersion: 0, version: '20.0' });
  });
  t.is((await display(c)).text, 'Disconnected');
  t.deepEqual((await display(c)).icons, ['circle-xmark']);
});
