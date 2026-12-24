// npm run test:unit
// The ribbon's content and the decisions behind its display (src/ribbon_core.js), and the
// command, preference and menu item that choose it over the language bar.
// test/ribbon.js covers the ribbon in the running app.
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadFrontend, root } = require('./support/frontend');
const { createJQuery } = require('./support/dom');

// Loaded by each test, so that a missing or broken module fails the tests that need it.
// eslint-disable-next-line import/no-dynamic-require, global-require -- root is computed
const core = () => require(path.join(root, 'src/ribbon_core.js'));

const { D: bundled } = loadFrontend({ files: ['src/lb.js'] });
const { order, tips } = bundled.lb;

// One item per line, as the ribbon shows it: the label left of the glyph, the glyph, the label
// right of it. A function has its dyadic meaning on the left and its monadic meaning on the
// right; an operator or a piece of syntax has its label on the right. Secondary items follow --.
const CONTENT = {
  Arithmetic: `
    Plus · + · Conj
    Minus · - · Neg
    Times · × · Sign
    Divide · ÷ · Recip
    --
    Mod · | · Abs
    Max · ⌈ · Ceil
    Min · ⌊ · Floor
    Circ · ○ · π ×
    GCD · ∨ ·
    LCM · ∧ ·`,
  Algebra: `
    Power · * · Exp
    Log · ⍟ · Ln
    Binom · ! · Fact
    Deal · ? · Roll
    --
    Decode · ⊥ ·
    Encode · ⊤ ·
    · ⍉ · Transp
    Mat div · ⌹ · Mat inv
    Mat mult · +.× ·
    Root · *∘÷⍨ ·`,
  Logic: `
    · ~ · NOT
    AND · ∧ ·
    OR · ∨ ·
    XOR · ≠ ·
    --
    NAND · ⍲ ·
    NOR · ⍱ ·
    XNOR · = ·
    IMPLY · ≤ ·
    CIMPLY · ≥ ·
    NIMPLY · > ·
    CNIMPLY · < ·`,
  Comparison: `
    Less · < ·
    Greater · > ·
    Equal · = ·
    Not Eq · ≠ ·
    --
    Match · ≡ ·
    Not match · ≢ ·
    Less or eq · ≤ ·
    Greater or eq · ≥ ·`,
  Structure: `
    Reshape · ⍴ · Shape
    Catenate · , · Ravel
    Take · ↑ · Mix
    Drop · ↓ · Split
    --
    · ≢ · Tally
    Cat first · ⍪ · Table
    · ∊ · Enlist
    Rotate · ⌽ · Reverse
    Rot first · ⊖ · Rev first
    Re-axis · ⍉ · Transp
    · ≡ · Depth
    Part encl · ⊂ · Enclose
    Partition · ⊆ · Nest`,
  Selection: `
    Index · ⌷ ·
    Pick · ⊃ · First
    Replicate · / ·
    Repl first · ⌿ ·
    --
    Expand · \\ ·
    Exp first · ⍀ ·
    Left · ⊣ · Same
    Right · ⊢ · Same
    Index · [;] ·`,
  Sets: `
    Without · ~ ·
    Intersect · ∩ ·
    Union · ∪ · Unique
    · ≠ · Uniq mask`,
  'Search & Order': `
    Index of · ⍳ · Indices
    Member · ∊ ·
    Interval · ⍸ · Where
    Find · ⍷ ·
    --
    Grades up · ⍋ · Grade up
    Grades down · ⍒ · Grade down
    Sorts up · ⊂⍤⍋⍛⌷ · Sort up
    Sorts down · ⊂⍤⍒⍛⌷ · Sort down`,
  Combinators: `
    · ⍤ · Atop
    · ⍥ · Over
    · ∘ · Beside
    · ⍛ · Behind`,
  'Function Application': `
    · ∘ · Bind
    · ⍨ · Const/Commute
    · / · Reduce
    · ⌿ · Reduce first
    --
    · \\ · Scan
    · ⍀ · Scan first
    · @ · At
    · & · Spawn
    · ⍠ · Variant
    · ⌶ · I-beam`,
  Iteration: `
    · ¨ · Each
    · ⍤ · Rank
    · ⍣ · Power
    · . · Inner prod
    --
    · ⌸ · Key
    · ⌺ · Stencil
    · ∘. · Outer prod
    · [] · Axis`,
  Execution: `
    · ⋄ · Statement sep
    · ⍝ · Comment
    · ⎕ · Eval input/stdout
    · ⍞ · stdin/stderr
    --
    · ⍎ · Execute
    · → · Branch
    · : · Label
    · # · Root
    · ## · Parent
    · () · Precede`,
  Values: `
    · ← · Assign
    · ¯ · Negative
    · ⍬ · Empty num vec
    · ⍕ · Format
    --
    · ⌷ · Materialise
    · '' · Char vec
    · [⋄] · High-rank
    · (⋄) · Vector
    · (:) · Namespace`,
  'Dfns & Dops': `
    · {} · Dfn/dop
    · ⍺ · Left arg
    · ⍵ · Right arg
    · : · Guard
    --
    · ∇ · Recur fn
    · ⍺⍺ · Left op
    · ⍵⍵ · Right op
    · :: · Err guard
    · ∇∇ · Recur op`,
};

// What stands for a group that has no room for its labels: an icon and a short name.
const TILES = `
  Arithmetic · + · Arith
  Algebra · * · Alg
  Logic · ∧ · Logic
  Comparison · = · Comp
  Structure · ⍴ · Struct
  Selection · ⊃ · Select
  Sets · ∪ · Sets
  Search & Order · ⍳ · Order
  Combinators · ∘ · Comb
  Function Application · ⍨ · Func
  Iteration · ⍣ · Iter
  Execution · ⋄ · Exec
  Values · ← · Vals
  Dfns & Dops · {} · Dfns`;

const glyphs = () => core().tabs[0].groups;
const group = (name) => glyphs().find((g) => g.name === name);
const itemsOf = (g) => [...g.primary, ...g.secondary];
const texts = (items) => items.map((x) => x.text);
const shown = (items) => items.map((x) => `${x.left || ''} · ${x.text} · ${x.right || ''}`.trim());
const listed = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);

test('the ribbon has one tab, for glyphs', () => {
  assert.deepEqual(core().tabs.map((t) => t.name), ['Glyphs']);
});

test('the groups are in order of priority', () => {
  assert.deepEqual(glyphs().map((g) => g.name), Object.keys(CONTENT));
});

Object.entries(CONTENT).forEach(([name, content]) => {
  test(`${name} has its primary and secondary items, with each label on its side`, () => {
    const lines = listed(content);
    const split = lines.includes('--') ? lines.indexOf('--') : lines.length;
    assert.deepEqual(shown(group(name).primary), lines.slice(0, split));
    assert.deepEqual(shown(group(name).secondary), lines.slice(split + 1));
  });
});

test('each group has an icon and a short name', () => {
  assert.deepEqual(glyphs().map((g) => `${g.name} · ${g.icon} · ${g.short}`), listed(TILES));
});

test('the icon of a group is one of its items', () => {
  glyphs().forEach((g) => assert.ok(texts(itemsOf(g)).includes(g.icon), g.name));
});

test('the primary items of a group fit the four rows of the ribbon', () => {
  glyphs().forEach((g) => assert.ok(g.primary.length >= 1 && g.primary.length <= 4, g.name));
});

test('every glyph of the language bar is in the ribbon', () => {
  const inRibbon = new Set(glyphs().flatMap(itemsOf).flatMap((x) => [...x.text]));
  assert.deepEqual([...order].filter((c) => /\S/.test(c) && !inRibbon.has(c)), []);
});

test('every item has a tooltip, its own or that of its language bar glyph', () => {
  glyphs().flatMap(itemsOf).forEach((x) => {
    const [title, text] = core().tip(x, tips);
    assert.ok(title.includes(x.text), `the title for ${x.text} names it`);
    assert.ok(text.length > 0, `${x.text} is explained`);
  });
});

test('brackets, parentheses and colons each have one tooltip for all their uses', () => {
  const tip = (text) => core().tip({ text }, tips);
  ['[;]', '[⋄]'].forEach((text) => assert.deepEqual(tip(text), tip('[]')));
  ['(⋄)', '(:)'].forEach((text) => assert.deepEqual(tip(text), tip('()')));
  ['Label', 'Guard'].forEach((use) => assert.ok(tip(':')[1].includes(use), use));
});

test('the tooltips of brackets and parentheses explain array notation from Dyalog 20.0', () => {
  ['20.0.52753', '21.0.55109', undefined].forEach((version) => {
    const [brackets, parentheses] = ['[]', '()'].map((text) => core().tip({ text }, tips, version));
    assert.equal(brackets[0], 'Brackets ([;] [⋄] [])');
    assert.match(brackets[1], /^Indexing:.*^Axis:.*^Matrix or other high-rank array:/ms);
    assert.equal(parentheses[0], 'Parentheses ((⋄) (:) ())');
    assert.match(parentheses[1], /^Precedence:.*^Vector:.*^Namespace:/ms);
  });
});

test('the tooltips of brackets and parentheses leave out array notation before Dyalog 20.0', () => {
  const [brackets, parentheses] = ['[]', '()'].map((text) => core().tip({ text }, tips, '19.0.50027'));
  assert.equal(brackets[0], 'Brackets ([;] [])');
  assert.match(brackets[1], /^Indexing:.*^Axis:/ms);
  assert.equal(parentheses[0], 'Parentheses (())');
  assert.match(parentheses[1], /^Precedence:/);
  assert.doesNotMatch(brackets[1] + parentheses[1], /⋄|array|Vector|Namespace/);
});

test('a language bar glyph has the interpreter\'s own tooltip', () => {
  const live = { '⍴': ['Rho (⍴)', 'from the interpreter'] };
  assert.deepEqual(core().tip(group('Structure').primary[0], live), ['Rho (⍴)', 'from the interpreter']);
});

// available(groups, bundledOrder, interpreterOrder, interpreterVersion)

test('every item is available when the interpreter knows every glyph', () => {
  assert.deepEqual(core().available(glyphs(), order, order), glyphs());
});

test('items with a glyph that the interpreter lacks are left out', () => {
  const before20 = core().available(glyphs(), order, order.replace('⍛', ''));
  const of = (name) => before20.find((g) => g.name === name);
  assert.deepEqual(texts(of('Combinators').primary), ['⍤', '⍥', '∘']);
  assert.deepEqual(texts(of('Search & Order').secondary), ['⍋', '⍒']);
  const count = (groups) => groups.flatMap(itemsOf).length;
  assert.equal(count(before20), count(glyphs()) - 3);
});

test('text that no language bar lists is always available', () => {
  const none = core().available(glyphs(), order, '');
  assert.deepEqual(none.flatMap(itemsOf).map((x) => x.text), [
    '[;]', '[]', ':', '#', '##', '()', "''", '(:)', '{}', ':', '::',
  ]);
});

test('array notation is available from Dyalog 20.0, and while the version is unknown', () => {
  ['20.0.52753', '21.0.55109', undefined].forEach((version) => {
    assert.deepEqual(core().available(glyphs(), order, order, version), glyphs());
  });
});

test('array notation is left out before Dyalog 20.0', () => {
  const before20 = core().available(glyphs(), order, order, '19.0.50027');
  const gone = glyphs().flatMap(itemsOf).filter((x) => !before20.flatMap(itemsOf).includes(x));
  assert.deepEqual(texts(gone), ['[⋄]', '(⋄)', '(:)']);
});

test('a group without available items is left out', () => {
  const names = core().available(glyphs(), order, '').map((g) => g.name);
  assert.deepEqual(names, ['Selection', 'Iteration', 'Execution', 'Values', 'Dfns & Dops']);
});

test('finding the available items leaves the ribbon\'s content alone', () => {
  const before = JSON.stringify(core().tabs);
  core().available(glyphs(), order, '');
  assert.equal(JSON.stringify(core().tabs), before);
});

// fit(widths, room): one { full, labelled, compact } per group, and the room for all of them

const three = [
  { full: 300, labelled: 100, compact: 20 },
  { full: 200, labelled: 120, compact: 30 },
  { full: 400, labelled: 150, compact: 40 },
];

test('all groups are full when there is room', () => {
  assert.deepEqual(core().fit(three, 900), ['full', 'full', 'full']);
});

test('groups lose their secondary items from the right', () => {
  assert.deepEqual(core().fit(three, 899), ['full', 'full', 'labelled']);
  assert.deepEqual(core().fit(three, 649), ['full', 'labelled', 'labelled']);
  assert.deepEqual(core().fit(three, 569), ['labelled', 'labelled', 'labelled']);
});

test('groups lose their labels from the right once none has secondary items', () => {
  assert.deepEqual(core().fit(three, 370), ['labelled', 'labelled', 'labelled']);
  assert.deepEqual(core().fit(three, 369), ['labelled', 'labelled', 'compact']);
  assert.deepEqual(core().fit(three, 259), ['labelled', 'compact', 'compact']);
  assert.deepEqual(core().fit(three, 169), ['compact', 'compact', 'compact']);
});

test('all groups are compact when even that is too wide', () => {
  assert.deepEqual(core().fit(three, 10), ['compact', 'compact', 'compact']);
  assert.deepEqual(core().fit([], 10), []);
});

// foldOut(group, level)

test('a full group has nothing in its fold-out', () => {
  assert.deepEqual(core().foldOut(group('Algebra'), 'full'), []);
});

test('a labelled group has its secondary items in its fold-out', () => {
  assert.deepEqual(core().foldOut(group('Algebra'), 'labelled'), group('Algebra').secondary);
  assert.deepEqual(core().foldOut(group('Sets'), 'labelled'), []);
});

test('a compact group has all its items in its fold-out', () => {
  assert.deepEqual(core().foldOut(group('Algebra'), 'compact'), itemsOf(group('Algebra')));
  assert.deepEqual(core().foldOut(group('Sets'), 'compact'), group('Sets').primary);
});

// scrolled(widths, room, button, at, step): where a scroll button takes a ribbon of compact groups.
// The button at an end covers part of the ribbon, unless that end has been reached.

const five = [100, 100, 100, 100, 100];

test('scrolling right makes the last group in view the first, clear of the button there', () => {
  assert.equal(core().scrolled(five, 320, 20, 0, 1), 180);
  assert.equal(core().scrolled(five, 300, 20, 0, 1), 180);
});

test('scrolling left makes the first group in view the last, clear of the button there', () => {
  assert.equal(core().scrolled(five, 220, 20, 280, -1), 200);
  assert.equal(core().scrolled(five, 220, 20, 200, -1), 100);
});

test('scrolling stops at the ends', () => {
  assert.equal(core().scrolled(five, 320, 20, 100, 1), 180);
  assert.equal(core().scrolled(five, 320, 20, 180, 1), 180);
  assert.equal(core().scrolled(five, 320, 20, 100, -1), 0);
  assert.equal(core().scrolled(five, 320, 20, 0, -1), 0);
});

test('scrolling moves on by a group when only one is in view', () => {
  assert.equal(core().scrolled(five, 110, 20, 0, 1), 80);
  assert.equal(core().scrolled(five, 110, 20, 80, 1), 180);
  assert.equal(core().scrolled(five, 110, 20, 390, -1), 310);
  assert.equal(core().scrolled(five, 110, 20, 310, -1), 210);
});

// ends(widths, room, at): the ends that the ribbon can be scrolled towards

test('a ribbon that fits cannot be scrolled', () => {
  assert.deepEqual(core().ends(five, 500, 0), { left: false, right: false });
});

test('a ribbon can be scrolled towards the groups out of view', () => {
  assert.deepEqual(core().ends(five, 300, 0), { left: false, right: true });
  assert.deepEqual(core().ends(five, 300, 100), { left: true, right: true });
  assert.deepEqual(core().ends(five, 300, 200), { left: true, right: false });
});

test('a fraction of a pixel out of view is not worth scrolling to', () => {
  assert.deepEqual(core().ends([100.4, 100.4], 200, 0), { left: false, right: false });
  assert.deepEqual(core().ends(five, 300, 199.5), { left: true, right: false });
});

// beside(box, width, room): where a tooltip goes that must not cover the box of the fold-out

const box = {
  left: 200, right: 400, top: 100, bottom: 300,
};

test('a tooltip goes to the right of the fold-out when there is room', () => {
  assert.deepEqual(core().beside(box, 300, 700), { left: 400, top: 100 });
});

test('a tooltip goes to the left of the fold-out when there is room only there', () => {
  assert.deepEqual(core().beside(box, 200, 599), { left: 0, top: 100 });
});

test('a tooltip goes below the fold-out when neither side has room', () => {
  assert.deepEqual(core().beside(box, 201, 600), { left: 200, top: 300 });
});

// typed(text, selection): what a click types over the selection, and the offsets in it between
// which the text is selected afterwards. Here ‹› stand around what is selected, or | at the caret.

const typing = (item, selection) => {
  const { text, from, to } = core().typed(item, selection);
  const selected = from === to ? '|' : `‹${text.slice(from, to)}›`;
  return text.slice(0, from) + selected + text.slice(to);
};

test('an item that is not an enclosure replaces the selection', () => {
  ['⍴', '⍺⍺', '##', ':', '::', '∘.'].forEach((item) => {
    assert.equal(typing(item, ''), `${item}|`);
    assert.equal(typing(item, 'abc'), `${item}|`);
  });
});

["''", '()', '[]', '{}'].forEach((pair) => {
  test(`${pair} takes the caret inside`, () => {
    assert.equal(typing(pair, ''), `${pair[0]}|${pair[1]}`);
  });
});

['()', '[]', '{}'].forEach((pair) => {
  test(`${pair} encloses a selection, and leaves it selected`, () => {
    assert.equal(typing(pair, "a+'b'"), `${pair[0]}‹a+'b'›${pair[1]}`);
  });
});

test("'' encloses a selection, doubles the quotes in it, and leaves it selected", () => {
  assert.equal(typing("''", 'abc'), "'‹abc›'");
  assert.equal(typing("''", "can't"), "'‹can''t›'");
  assert.equal(typing("''", "'a' 'b'"), "'‹''a'' ''b''›'");
});

['[;]', '[⋄]', '(⋄)', '(:)'].forEach((item) => {
  const [open, middle, close] = item;
  test(`${item} has its middle selected`, () => {
    assert.equal(typing(item, ''), `${open}‹${middle}›${close}`);
  });
  test(`${item} takes a selection before its middle, and leaves both selected`, () => {
    assert.equal(typing(item, "a+'b'"), `${open}‹a+'b'${middle}›${close}`);
  });
});

// Choosing the ribbon: the commands and the default menu, over the stand-in DOM

function commands() {
  const dom = createJQuery();
  const $ = Object.assign(dom.$, { extend: Object.assign, err: () => {} });
  const timers = [];
  // electron: false keeps km.js off os-locale; the Tauri shim (window.__RIDE__) stays.
  const { D } = loadFrontend({
    electron: false,
    files: [
      'src/cmds.js', 'src/prf_core.js', 'src/menu_dsl.js', 'src/prf.js', 'src/prf_menu.js',
      'src/kbds.js', 'src/prf_shc_core.js', 'src/prf_shc.js', 'src/km.js', 'src/menu.js',
    ],
    extra: {
      $, document: dom.document, J: {}, setTimeout: (fn) => timers.push(fn),
    },
  });
  timers.forEach((fn) => fn());
  return { D, dom };
}

test('the language bar shows by default, not the ribbon', () => {
  const { D } = commands();
  assert.equal(D.prf.lbar(), 1);
  assert.equal(D.prf.ribbon(), 0);
});

test('View > Use Ribbon follows Show Language Bar, is checked while the ribbon is chosen, and toggles it', () => {
  const { D, dom } = commands();
  D.ide = { focusedWin: {} };
  // As in src/ide.js, the menu is rebuilt when the preference changes.
  const install = () => D.installMenu(D.parseMenuDSL(D.prf.menu.getDefault()));
  D.prf.ribbon(install);
  install();
  const view = () => dom.doc('.menu > .m-sub').toArray()
    .find((el) => dom.doc(el).find('> .m-opener').text() === 'View');
  const label = (el) => dom.doc(el).children('span').first().text();
  const items = () => dom.doc(view()).find('> .m-box > a').toArray();
  const item = () => items().find((el) => label(el) === 'Use Ribbon');
  const choose = () => {
    dom.click(dom.doc(view()).find('> .m-opener')[0]);
    dom.click(item());
  };
  assert.deepEqual(items().slice(0, 2).map(label), ['Show Language Bar', 'Use Ribbon']);
  assert.equal(dom.doc(item()).hasClass('m-checked'), false);
  choose();
  assert.equal(D.prf.ribbon(), 1);
  assert.equal(dom.doc(item()).hasClass('m-checked'), true);
  choose();
  assert.equal(D.prf.ribbon(), 0);
  assert.equal(dom.doc(item()).hasClass('m-checked'), false);
});

test('a shortcut can be given to the command that switches to the ribbon', () => {
  const { D } = commands();
  const [code, description, keys] = D.cmds.find(([c]) => c === 'RBN');
  assert.deepEqual([code, description, keys.length], ['RBN', 'Toggle ribbon', 0]);
});
