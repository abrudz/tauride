const test = require('ava');
const { Key } = require('webdriverio');
const {
  sessionLastLines, inWin, tfw, keys, click, moveTo, parkPointer,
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

// Sets the width of the page, or of the window around it.
const setWidth = async (c, width) => {
  if (c.zf) await c.page.setViewportSize({ width, height: 800 });
  else await c.setWindowRect(null, null, width, 800);
  await c.waitUntil(async () => Math.abs(await c.execute(() => window.innerWidth) - width) <= 40, {
    timeout, timeoutMsg: `the window did not become ${width} px wide`,
  });
};

// The groups as shown, from left to right.
const groups = (c) => c.execute(() => [...I.rbn.querySelectorAll('.rbn_group')].map((g) => ({
  name: g.dataset.name,
  level: g.dataset.level,
  glyphs: [...g.querySelectorAll('.rbn_item')].filter((b) => b.offsetWidth).map((b) => b.dataset.text),
  labels: [...g.querySelectorAll('.rbn_label')].filter((e) => e.offsetWidth && e.textContent).length,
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
  await click(c, await itemAt(c, '()', 'Enclosures'));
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
  await click(c, await itemAt(c, '[]', 'Enclosures'));
  await sessionEndsWith(c, 'a[b]');
  t.pass();
});

test('a click types into the Find field when that has the focus', async (t) => {
  const c = t.context.app.client;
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
  await click(c, await itemAt(c, '⍵', 'Dfns & Dops'));
  await c.waitUntil(async () => await c.execute((s) => document.querySelector(s).value, find) === '⍵', {
    timeout, timeoutMsg: 'the Find field did not take the glyph',
  });
  t.true(await c.execute((s) => document.activeElement === document.querySelector(s), find));
  t.is((await c.execute(sessionLastLines, 1))[0].trim(), '⍺⍵');
});

test('an item has the tooltip of its glyph, right below it', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  const tipBelow = async (at, title) => {
    await moveTo(c, at);
    await c.waitUntil(() => c.execute((s) => !I.lb_tip.hidden
      && I.lb_tip_desc.textContent.toUpperCase() === s, title), { timeout, timeoutMsg: `no tooltip ${title}` });
    const tip = await c.execute(() => {
      const r = I.lb_tip.getBoundingClientRect();
      return { top: r.top, left: r.left, right: r.right };
    });
    t.true(Math.abs(tip.top - at.bottom) <= 10, `the tooltip for ${title} is at ${tip.top}, its item ends at ${at.bottom}`);
    t.true(tip.left < at.right && tip.right > at.left, `the tooltip for ${title} is under its item`);
  };
  await tipBelow(await itemAt(c, '⍤', 'Iteration'), 'JOT DIAERESIS (⍤)');
  await parkPointer(c);
  await foldedOut(c, 'Iteration');
  await tipBelow(await itemAt(c, '⌸'), 'QUAD EQUAL (⌸)');
});

test('a fold-out holds what its group does not show with a label', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  await setWidth(c, 1000);
  await settled(c);
  const inFoldOut = async (name) => {
    await foldedOut(c, name);
    const texts = await c.execute(() => [...I.rbn_fold.querySelectorAll('.rbn_item')]
      .map((b) => b.dataset.text));
    await unfold(c, name);
    await c.waitUntil(() => folded(c), { timeout, timeoutMsg: 'the arrow did not close the fold-out' });
    return texts;
  };
  const all = await groups(c);
  t.is(all.find((g) => g.name === 'Arithmetic').level, 'labelled');
  t.deepEqual(await inFoldOut('Arithmetic'), ['|', '⌈', '⌊', '○', '∨', '∧']);
  t.is(all.find((g) => g.name === 'Iteration').level, 'compact');
  t.deepEqual(await inFoldOut('Iteration'), ['¨', '⍤', '⍣', '.', '∘.', '⌸', '⌺']);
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
      t.true(g.glyphs.length > 0, `${g.name} shows glyphs at ${width} px`);
      t.is(g.labels > 0, g.level !== 'compact', `labels of ${g.name} at ${width} px`);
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
  const composition = async () => (await groups(c)).find((g) => g.name === 'Composition').glyphs;
  t.deepEqual(await composition(), ['∘', '⍛', '⍤', '⍥']);
  await c.execute(() => D.ide.handlers.ReplyGetLanguageBar({
    entries: [...D.lb.order].filter((x) => x !== '⍛').map((x) => (
      { avchar: x, name: x, helptext: (D.lb.tips[x] || ['', ''])[1].split('\n') }
    )),
  }));
  t.deepEqual(await composition(), ['∘', '⍤', '⍥']);
});

test('the keyboard button of the ribbon opens the shortcuts preferences', async (t) => {
  const c = t.context.app.client;
  await useRibbon(c);
  await c.execute(() => { D.prf_ui = (tab) => { window.ribbonTab = tab; }; });
  await click(c, await c.$('#rbn_prf'));
  t.is(await c.execute(() => window.ribbonTab), 'shc');
});
