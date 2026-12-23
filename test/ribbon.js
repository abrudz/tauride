const test = require('ava');
const { Key } = require('webdriverio');
const {
  sessionLastLines, inWin, tfw, keys, click, moveTo,
} = require('./_utils');

// The ribbon in the running app. tests-node/ribbon.js covers its content and the choice of what
// to show at a given width.
tfw.init({ src: 'se', interpreter: true });

const timeout = 10000;

const command = (c, code) => c.execute(inWin, 0, `<${code}>`);
const visible = (c) => c.execute(() => ({
  bar: I.lb.offsetHeight > 0, ribbon: I.rbn.offsetHeight > 0,
}));

// The gap between the bar in use, or the top of the page, and the panes below it.
const gap = (c) => c.execute(() => {
  const bar = [I.lb, I.rbn].find((e) => e.offsetHeight);
  const menu = document.querySelector('body > .menu');
  const above = bar || (menu && menu.offsetHeight ? menu : null);
  return Math.round(I.ide.getBoundingClientRect().top
    - (above ? above.getBoundingClientRect().bottom : 0));
});
const settled = (c) => c.waitUntil(async () => Math.abs(await gap(c)) <= 1, {
  timeout, timeoutMsg: 'the panes do not start right below the bar in use',
});

const useRibbon = async (c) => {
  await command(c, 'RBN');
  await c.waitUntil(async () => (await visible(c)).ribbon, { timeout, timeoutMsg: 'the ribbon did not show' });
  await settled(c);
};

// Sets the width of the page, or of the window around it, and waits for the ribbon to be fitted
// to it. The panes are sized right after the ribbon (updTopBtm in src/ide.js).
const setWidth = async (c, width) => {
  if (c.zf) await c.page.setViewportSize({ width, height: 800 });
  else await c.setWindowRect(null, null, width, 800);
  await c.waitUntil(async () => Math.abs(await c.execute(() => window.innerWidth) - width) <= 40, {
    timeout, timeoutMsg: `the window did not become ${width} px wide`,
  });
  await c.waitUntil(() => c.execute(() => D.ide.gl.width === I.ide.clientWidth), {
    timeout, timeoutMsg: `the panes did not follow the window to ${width} px`,
  });
};

// The groups as shown, from left to right.
const groups = (c) => c.execute(() => [...I.rbn.querySelectorAll('.rbn_group')].map((g) => ({
  name: g.dataset.name,
  level: g.dataset.level,
  glyphs: [...g.querySelectorAll('.rbn_item')].filter((b) => b.offsetWidth).map((b) => b.dataset.text),
  labels: [...g.querySelectorAll('.rbn_label')].filter((e) => e.offsetWidth && e.textContent).length,
  names: [...g.querySelectorAll('.rbn_icon,.rbn_short,.rbn_name')].filter((e) => e.offsetWidth)
    .map((e) => e.textContent),
  right: g.getBoundingClientRect().right,
})));

// The centre and the box of an item, in a group of the ribbon or, without a group, in the
// fold-out.
const itemAt = async (c, text, name) => {
  const at = await c.execute((glyph, group) => {
    const scope = group
      ? [...I.rbn.querySelectorAll('.rbn_group')].find((g) => g.dataset.name === group) : I.rbn_fold;
    const b = [...scope.querySelectorAll('.rbn_item')].find((x) => x.offsetWidth && x.dataset.text === glyph);
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return {
      x: r.x + r.width / 2, y: r.y + r.height / 2, left: r.left, right: r.right, bottom: r.bottom,
    };
  }, text, name);
  if (!at) throw new Error(`${name || 'the fold-out'} does not show ${text}`);
  return at;
};

const unfold = async (c, name) => {
  const at = await c.execute((group) => {
    const g = [...I.rbn.querySelectorAll('.rbn_group')].find((x) => x.dataset.name === group);
    const r = g.querySelector('.rbn_more').getBoundingClientRect();
    return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
  }, name);
  if (!at) throw new Error(`${name} has no fold-out`);
  await click(c, at);
};
const folded = (c) => c.execute(() => I.rbn_fold.hidden);
const foldedOut = async (c, name) => {
  await unfold(c, name);
  await c.waitUntil(async () => !(await folded(c)), { timeout, timeoutMsg: 'the fold-out did not open' });
};

// Clicks an item, in the fold-out if its group has no room for labels.
const choose = async (c, text, name) => {
  const { level } = (await groups(c)).find((g) => g.name === name);
  if (level === 'compact') await foldedOut(c, name);
  await click(c, await itemAt(c, text, level === 'compact' ? undefined : name));
};

// The items in the fold-out of a group, which is then closed again.
const inFoldOut = async (c, name) => {
  await foldedOut(c, name);
  const texts = await c.execute(() => [...I.rbn_fold.querySelectorAll('.rbn_item')]
    .map((b) => b.dataset.text));
  await unfold(c, name);
  await c.waitUntil(() => folded(c), { timeout, timeoutMsg: 'the arrow did not close the fold-out' });
  return texts;
};

const sessionEndsWith = async (c, expected) => {
  await c.waitUntil(async () => (await c.execute(sessionLastLines, 1))[0].endsWith(expected), {
    timeout, timeoutMsg: `the input line does not end with ${expected}`,
  });
};

test('RBN swaps the language bar for the ribbon and back', async (t) => {
  const c = t.context.app.client;
  t.deepEqual(await visible(c), { bar: true, ribbon: false });
  await command(c, 'RBN');
  t.deepEqual(await visible(c), { bar: false, ribbon: true });
  await settled(c);
  await command(c, 'RBN');
  t.deepEqual(await visible(c), { bar: true, ribbon: false });
  await settled(c);
});

test('LBR hides and shows the ribbon while the ribbon is in use', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  await command(c, 'LBR');
  t.deepEqual(await visible(c), { bar: false, ribbon: false });
  await settled(c);
  await command(c, 'LBR');
  t.deepEqual(await visible(c), { bar: false, ribbon: true });
  await settled(c);
});

test('a click types the glyph at the caret and leaves the focus in the Session', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  await c.execute(() => {
    const { me } = D.ide.wins[0];
    me.focus();
    me.trigger('test', 'type', { text: 'ab' });
    me.trigger('test', 'cursorLeft');
  });
  await click(c, await itemAt(c, '÷', 'Arithmetic'));
  await sessionEndsWith(c, 'a÷b');
  t.true(await c.execute(() => D.ide.wins[0].hasFocus()));
});

test('brackets take the caret inside', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  await c.execute(() => D.ide.wins[0].me.focus());
  await choose(c, '()', 'Enclosures');
  await sessionEndsWith(c, '()');
  await keys(c, 'x');
  await sessionEndsWith(c, '(x)');
  t.pass();
});

test('brackets enclose the selection', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  await c.execute(() => {
    const { me } = D.ide.wins[0];
    me.focus();
    me.trigger('test', 'type', { text: 'ab' });
    me.trigger('test', 'cursorLeftSelect');
  });
  await choose(c, '[]', 'Enclosures');
  await sessionEndsWith(c, 'a[b]');
  t.pass();
});

test('brackets enclose each of several selections, as one step for Undo', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  await c.execute(() => {
    const { me } = D.ide.wins[0];
    me.focus();
    me.trigger('test', 'type', { text: 'ab cde' });
    const line = me.getModel().getLineCount();
    me.setSelections([[7, 9], [10, 13]].map(([a, b]) => new monaco.Selection(line, a, line, b)));
  });
  await choose(c, '()', 'Enclosures');
  await sessionEndsWith(c, ' (ab) (cde)');
  await command(c, 'UND');
  await sessionEndsWith(c, ' ab cde');
  t.pass();
});

// On macOS the app gives the keyboard back to the last used window half a second after the
// session page has started (src/ide.js). A timer as long that is set later fires later.
const startupFocusDone = (c) => c.execute(async () => {
  if (!D.mac) return;
  await new Promise((resolve) => { setTimeout(resolve, 500); });
  if (D.wm) await D.wm.main().isFocused(); // the app asks this before it moves the focus
});

test('a click types into the Find field when that has the focus', async (t) => {
  const c = t.context.app.client;
  await startupFocusDone(c);
  await useRibbon(c);
  await c.execute(() => {
    const { me } = D.ide.wins[0];
    me.trigger('test', 'type', { text: '⍺⍵' });
    D.commands.SC(me);
  });
  const find = '.find-widget textarea[aria-label="Find"]';
  await (await c.$(find)).waitForDisplayed();
  await c.execute((selector) => {
    const field = document.querySelector(selector);
    field.focus();
    field.select();
  }, find);
  await choose(c, '⍵', 'Dfns & Dops');
  await c.waitUntil(async () => await c.execute((s) => document.querySelector(s).value, find) === '⍵', {
    timeout, timeoutMsg: 'the Find field did not take the glyph',
  });
  t.true(await c.execute((s) => document.activeElement === document.querySelector(s), find));
  t.is((await c.execute(sessionLastLines, 1))[0].trim(), '⍺⍵');
});

// Points at an item and returns the boxes of the tooltip, the ribbon and the fold-out.
const pointAt = async (c, at, title) => {
  await moveTo(c, at);
  await c.waitUntil(() => c.execute((s) => !I.lb_tip.hidden
    && I.lb_tip_desc.textContent.toUpperCase() === s, title), { timeout, timeoutMsg: `no tooltip ${title}` });
  return c.execute(() => [I.lb_tip, I.rbn, I.rbn_fold].map((e) => {
    const r = e.getBoundingClientRect();
    return {
      top: r.top, bottom: r.bottom, left: r.left, right: r.right,
    };
  }));
};

test('the tooltip of an item is below the ribbon, clear of the other items', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  const at = await itemAt(c, '+', 'Arithmetic');
  const [tip, ribbon] = await pointAt(c, at, 'PLUS (+)');
  t.true(Math.abs(tip.top - ribbon.bottom) <= 1, `the tooltip is at ${tip.top}, the ribbon ends at ${ribbon.bottom}`);
  t.true(tip.left < at.right && tip.right > at.left, 'the tooltip is under its item');
});

['Structure', 'Enclosures'].forEach((name) => {
  test(`the tooltip of an item in the fold-out of ${name} is beside the fold-out`, async (t) => {
    const c = t.context.app.client;
    await useRibbon(c);
    await setWidth(c, 1000);
    await foldedOut(c, name);
    const [text, title] = name === 'Structure' ? ['⊖', 'CIRCLE BAR (⊖)'] : ['()', 'PARENTHESES (())'];
    const [tip, , fold] = await pointAt(c, await itemAt(c, text), title);
    t.true(tip.left >= fold.right - 1 || tip.right <= fold.left + 1, 'the tooltip covers the fold-out');
    t.true(tip.left >= 0 && tip.right <= await c.execute(() => window.innerWidth), 'the tooltip is in view');
  });
});

test('the tooltip of an item is below the fold-out when neither side has room', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  await setWidth(c, 500);
  await foldedOut(c, 'Structure');
  const [tip, , fold] = await pointAt(c, await itemAt(c, '⊖'), 'CIRCLE BAR (⊖)');
  const room = await c.execute(() => window.innerWidth);
  const width = tip.right - tip.left;
  t.true(fold.left < width && room - fold.right < width, 'neither side has room');
  t.true(Math.abs(tip.top - fold.bottom) <= 1, `the tooltip is at ${tip.top}, the fold-out ends at ${fold.bottom}`);
  t.true(tip.left >= 0 && tip.right <= room, 'the tooltip is in view');
});

test('while a fold-out is open, only its own items have a tooltip', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  const titles = () => c.execute(() => I.rbn.querySelectorAll('[title]').length);
  const before = await titles();
  t.true(before >= 15, 'each group has its full name as a title');
  const plus = await itemAt(c, '+', 'Arithmetic');
  await foldedOut(c, 'Arithmetic');
  t.is(await titles(), 0);
  await moveTo(c, plus);
  // Ten times as long as a tooltip takes to show.
  await c.execute(() => new Promise((done) => { setTimeout(done, 200); }));
  t.true(await c.execute(() => I.lb_tip.hidden), 'an item outside the fold-out has a tooltip');
  await pointAt(c, await itemAt(c, '|'), 'STILE (|)');
  await unfold(c, 'Arithmetic');
  await c.waitUntil(() => folded(c), { timeout, timeoutMsg: 'the arrow did not close the fold-out' });
  t.is(await titles(), before);
  await pointAt(c, plus, 'PLUS (+)');
});

test('a fold-out holds what its group does not show with a label', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  await setWidth(c, 1000);
  await settled(c);
  const all = await groups(c);
  t.is(all.find((g) => g.name === 'Arithmetic').level, 'labelled');
  t.deepEqual(await inFoldOut(c, 'Arithmetic'), ['|', '⌈', '⌊', '○', '∨', '∧']);
  t.is(all.find((g) => g.name === 'Iteration').level, 'compact');
  t.deepEqual(await inFoldOut(c, 'Iteration'), ['¨', '⍤', '⍣', '.', '∘.', '⌸', '⌺']);
});

test('the π in the label of ○ is italic, and the rest of the label is not', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  await foldedOut(c, 'Arithmetic');
  t.deepEqual(await c.execute(() => {
    const label = I.rbn_fold.querySelector('.rbn_item[data-text="○"] .rbn_label:last-child');
    const style = (e) => window.getComputedStyle(e).fontStyle;
    const parts = [...label.children].map((e) => [e.textContent, style(e)]);
    return [label.textContent, style(label), parts];
  }), ['π ×', 'normal', [['π', 'italic']]]);
});

test('choosing an item in a fold-out types it and closes the fold-out', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  await c.execute(() => D.ide.wins[0].me.focus());
  await foldedOut(c, 'Iteration');
  await click(c, await itemAt(c, '∘.'));
  await sessionEndsWith(c, '∘.');
  t.true(await folded(c));
  t.true(await c.execute(() => D.ide.wins[0].hasFocus()));
});

test('a click elsewhere closes the fold-out', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  await foldedOut(c, 'Iteration');
  const session = await c.execute(() => ({
    x: window.innerWidth / 2, y: window.innerHeight * 0.75,
  }));
  await click(c, session);
  await c.waitUntil(() => folded(c), { timeout, timeoutMsg: 'the fold-out stayed open' });
  t.pass();
});

test('Escape closes the fold-out and not the editor', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  const editor = () => c.execute(() => +Object.keys(D.ide.wins).find((id) => +id) || 0);
  await c.execute(() => D.send('Edit', {
    win: 0, text: 'ribbonFixture', pos: 0, unsaved: {},
  }));
  await c.waitUntil(async () => await editor() > 0, { timeout, timeoutMsg: 'the editor did not open' });
  const id = await editor();
  await c.waitUntil(() => c.execute((x) => D.ide.wins[x].hasFocus(), id), {
    timeout, timeoutMsg: 'the editor did not take the focus',
  });
  await foldedOut(c, 'Iteration');
  await keys(c, Key.Escape);
  await c.waitUntil(() => folded(c), { timeout, timeoutMsg: 'the fold-out stayed open' });
  // The interpreter answers in order, so a close asked for by that key would come before this.
  await c.execute(() => D.ide.exec(["'still open'"], 0));
  await c.waitUntil(async () => (await c.execute(sessionLastLines, 4)).includes('still open'), {
    timeout, timeoutMsg: 'the Session did not run the marker',
  });
  t.is(await editor(), id);
  await c.execute((x) => D.ide.wins[x].focus(), id);
  await keys(c, Key.Escape);
  await c.waitUntil(async () => await editor() === 0, {
    timeout, timeoutMsg: 'the next Escape did not close the editor',
  });
});

test('a group without room for labels opens its fold-out from anywhere on it, and types nothing', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  await setWidth(c, 1000);
  await c.execute(() => {
    const { me } = D.ide.wins[0];
    me.focus();
    me.trigger('test', 'type', { text: 'ab' });
  });
  for (const part of ['icon', 'short', 'arrow']) {
    const at = await c.execute((name) => {
      const r = I.rbn.querySelector(`.rbn_group[data-name=Iteration] .rbn_${name}`).getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, part);
    await click(c, at);
    await c.waitUntil(async () => !(await folded(c)), { timeout, timeoutMsg: `the ${part} did not open the fold-out` });
    t.is(await c.execute(() => I.rbn_fold_name.textContent), 'Iteration');
    await click(c, at);
    await c.waitUntil(() => folded(c), { timeout, timeoutMsg: `the ${part} did not close the fold-out` });
  }
  await keys(c, 'c');
  await sessionEndsWith(c, ' abc');
  t.pass();
});

test('the ribbon is as high without labels as with them', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  const height = () => c.execute(() => I.rbn.offsetHeight);
  await setWidth(c, 1200);
  const labelled = await height();
  await setWidth(c, 600);
  t.true((await groups(c)).every((g) => g.level === 'compact'));
  t.is(await height(), labelled);
});

// The scroll buttons that show, and the groups in view, in whole or in part, between them.
const scrollState = (c) => c.execute(() => {
  const [left, right] = [I.rbn_left, I.rbn_right].map((e) => e.offsetWidth > 0);
  const from = left ? I.rbn_left.getBoundingClientRect().right : 0;
  const to = right ? I.rbn_right.getBoundingClientRect().left : window.innerWidth;
  const inView = [...I.rbn.querySelectorAll('.rbn_group')].filter((g) => {
    const r = g.getBoundingClientRect();
    return r.right > from + 2 && r.left < to - 2;
  }).map((g) => g.dataset.name);
  return {
    left, right, first: inView[0], last: inView[inView.length - 1], at: I.rbn_groups.scrollLeft,
  };
});
// Clicks a scroll button and returns the state once the ribbon has stopped.
const scroll = async (c, button) => {
  const before = await scrollState(c);
  await click(c, await c.$(button));
  let last = before;
  await c.waitUntil(async () => {
    const now = await scrollState(c);
    const still = now.at !== before.at && now.at === last.at;
    last = now;
    return still;
  }, { timeout, timeoutMsg: `${button} did not scroll the ribbon` });
  return last;
};

test('a ribbon too narrow for its groups has a button at each end that it can scroll towards', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  const buttons = async () => {
    const { left, right } = await scrollState(c);
    return { left, right };
  };
  t.deepEqual(await buttons(), { left: false, right: false });
  await setWidth(c, 400);
  t.deepEqual(await buttons(), { left: false, right: true });
  await c.execute(() => { I.rbn_groups.scrollLeft = 60; });
  await c.waitUntil(async () => (await buttons()).left, { timeout, timeoutMsg: 'no button on the left' });
  t.deepEqual(await buttons(), { left: true, right: true });
  await c.execute(() => { I.rbn_groups.scrollLeft = 10000; });
  await c.waitUntil(async () => !(await buttons()).right, { timeout, timeoutMsg: 'a button on the right at the end' });
  t.deepEqual(await buttons(), { left: true, right: false });
  await setWidth(c, 1000);
  t.deepEqual(await buttons(), { left: false, right: false });
});

test('a scroll button brings the group at its end to the other end', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  await setWidth(c, 400);
  await c.execute(() => D.ide.wins[0].me.focus());
  let state = await scrollState(c);
  t.is(state.first, 'Arithmetic');
  for (let i = 0; state.right && i < 15; i += 1) {
    const { last } = state;
    state = await scroll(c, '#rbn_right');
    if (state.right) t.is(state.first, last);
  }
  t.is(state.last, 'Enclosures');
  for (let i = 0; state.left && i < 15; i += 1) {
    const { first } = state;
    state = await scroll(c, '#rbn_left');
    if (state.left) t.is(state.last, first);
  }
  t.is(state.at, 0);
  t.true(await c.execute(() => D.ide.wins[0].hasFocus()));
});

test('scrolling the ribbon closes the fold-out', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  await setWidth(c, 400);
  await foldedOut(c, 'Logic');
  await c.execute(() => { I.rbn_groups.scrollLeft = 60; });
  await c.waitUntil(() => folded(c), { timeout, timeoutMsg: 'the fold-out stayed open' });
  t.pass();
});

test('a narrower window shows fewer labels, and every group stays in view', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  const RANK = { full: 0, labelled: 1, compact: 2 };
  const at = async (width) => {
    await setWidth(c, width);
    await settled(c);
    let all;
    await c.waitUntil(async () => {
      all = await groups(c);
      const room = await c.execute(() => window.innerWidth);
      return all.every((g) => g.right <= room);
    }, { timeout, timeoutMsg: `the ribbon does not fit ${width} px` });
    t.is(all.length, 15);
    // Groups lose detail from the right.
    all.slice(1).forEach((g, i) => t.true(
      RANK[g.level] - RANK[all[i].level] >= 0,
      `${g.name} is ${g.level} right of ${all[i].name}, which is ${all[i].level}, at ${width} px`,
    ));
    all.forEach((g) => {
      const compact = g.level === 'compact';
      t.is(g.glyphs.length > 0, !compact, `glyphs of ${g.name} at ${width} px`);
      t.is(g.labels > 0, !compact, `labels of ${g.name} at ${width} px`);
      // An icon and a short name stand for a compact group.
      t.is(g.names.length, compact ? 2 : 1, `${g.name} at ${width} px is named ${g.names}`);
      if (!compact) t.is(g.names[0], g.name);
    });
    return all.filter((g) => g.level !== 'compact').length;
  };
  const wide = await at(1200);
  const narrow = await at(800);
  t.true(wide > narrow, `${wide} groups with labels at 1200 px, ${narrow} at 800 px`);
  t.is(await at(1200), wide, 'the labels come back');
});

test('the ribbon follows the font size, and the panes start right below it', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  const height = () => c.execute(() => I.rbn.offsetHeight);
  const normal = await height();
  t.true(normal >= 80 && normal <= 120, `the ribbon is ${normal} px high`);
  for (let i = 0; i < 4; i += 1) await command(c, 'ZMI');
  await c.waitUntil(async () => await height() > normal, { timeout, timeoutMsg: 'the ribbon did not grow' });
  await settled(c);
  await command(c, 'ZMR');
  await c.waitUntil(async () => await height() === normal, { timeout, timeoutMsg: 'the ribbon did not shrink back' });
  await settled(c);
});

test('glyphs that the interpreter lacks are not offered', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  await setWidth(c, 1000);
  const combinators = () => inFoldOut(c, 'Combinators');
  t.deepEqual(await combinators(), ['⍤', '⍥', '∘', '⍛']);
  await c.execute(() => D.ide.handlers.ReplyGetLanguageBar({
    entries: [...D.lb.order].filter((x) => x !== '⍛').map((x) => (
      { avchar: x, name: x, helptext: (D.lb.tips[x] || ['', ''])[1].split('\n') }
    )),
  }));
  t.deepEqual(await combinators(), ['⍤', '⍥', '∘']);
});
