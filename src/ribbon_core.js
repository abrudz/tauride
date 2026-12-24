// The ribbon without the DOM: what it offers, which items an interpreter supports, how much of
// each group fits, and what a click types. Loads as a plain script (D.ribbonCore) and as a node
// module. src/ribbon.js shows it.
(function ribbonCoreModule(root) {
  // A function has its dyadic meaning left of the glyph and its monadic meaning right of it.
  const fn = (left, text, right = '') => ({ text, left, right });
  // An operator or a piece of syntax has one label, right of the glyph.
  const op = (text, right) => ({ text, left: '', right });

  // An item that needs a version of Dyalog.
  const since = (version, item) => ({ ...item, since: version });

  // Whether the interpreter, of the version it gives, is at least of another. A version that is
  // not known yet counts as current.
  const isFrom = (first, version) => !(parseFloat(version) < first);
  const ARRAY_NOTATION = 20;

  // One tooltip for all the uses of a pair of brackets, and one for those of parentheses.
  // arrays: whether the interpreter has array notation.
  const brackets = (arrays) => [
    `Brackets (${arrays ? '[;] [⋄] []' : '[;] []'})`,
    `Indexing:\n\n      10 20 30[2]\n20\n\n      mat[2;]\n\nAxis:\n\n      +/[1] mat${
      arrays ? '\n\nMatrix or other high-rank array:\n\n      [1 2 ⋄ 3 4]\n1 2\n3 4' : ''}`,
  ];
  const parentheses = (arrays) => [
    `Parentheses (${arrays ? '(⋄) (:) ()' : '()'})`,
    `Precedence:\n\n      (2+3)×4\n20${
      arrays ? "\n\nVector:\n\n      ('Hi' ⋄ 42)\n\nNamespace:\n\n      n ← (x:1 ⋄ y:2)\n      n.y\n2" : ''}`,
  ];

  // Tooltips of the items that are not a single glyph of the language bar: a title and a text,
  // in the form of D.lb.tips, or a function that gives them.
  const TIPS = {
    '*∘÷⍨': ['Root (*∘÷⍨)', 'Dyadic function:   Root\n\n      2 *∘÷⍨ 16 49\n4 7\n\nThe same as 16 49*÷2'],
    '+.×': ['Matrix multiplication (+.×)', 'Dyadic function:   Matrix Product\n\n      1 2 3 +.× 4 5 6\n32\n\n      mat\n1 2\n3 4\n      mat +.× mat\n 7 10\n15 22\n\nAn inner product: see also the operator f.g'],
    '∘.': ['Outer product (∘.)', 'Monadic operator: Outer Product\n\nUsed as ∘.g\n\n      1 2 3 ∘.× 1 2 3 4\n1 2 3  4\n2 4 6  8\n3 6 9 12'],
    '⊂⍤⍋⍛⌷': ['Sort up (⊂⍤⍋⍛⌷)', "Monadic function:  Sort ascending\n\n      ⊂⍤⍋⍛⌷ 3 1 4 1 5\n1 1 3 4 5\n\nDyadic function:   Sort the right argument by the left\n\n      3 1 2 ⊂⍤⍋⍛⌷ 'abc'\nbca"],
    '⊂⍤⍒⍛⌷': ['Sort down (⊂⍤⍒⍛⌷)', "Monadic function:  Sort descending\n\n      ⊂⍤⍒⍛⌷ 3 1 4 1 5\n5 4 3 1 1\n\nDyadic function:   Sort the right argument by the left\n\n      3 1 2 ⊂⍤⍒⍛⌷ 'abc'\nacb"],
    '#': ['Root namespace (#)', 'Niladic:  Root namespace\n\nThe top level of the workspace:\n\n      #.x ← 3'],
    '##': ['Parent namespace (##)', 'Niladic:  Parent namespace\n\nThe space that contains the current one:\n\n      ##.x\n\nThe space that contains ns:\n\n      ns.##'],
    '{}': ['Braces ({})', 'Dfn (function):\n\n      {⍵÷2} 10\n5\n\n      3 {⍺+⍵} 4\n7\n\nDop (operator), if ⍺⍺ or ⍵⍵ appears:\n\n      twice ← {⍺⍺ ⍺⍺ ⍵}\n\nIn the header of a tradfn:\n    {r} ← Foo y      the result is shy\n    r ← {x} Foo y    the left argument is optional'],
    '⍺⍺': ['Double Alpha (⍺⍺)', 'Alpha Alpha Syntax:     Left operand of a dop\n\n      twice ← {⍺⍺ ⍺⍺ ⍵}\n      +∘1 twice 5\n7'],
    '⍵⍵': ['Double Omega (⍵⍵)', 'Omega Omega Syntax:     Right operand of a dop\n\n      atop ← {⍺⍺ ⍵⍵ ⍵}\n      -atop÷ 4\n¯0.25'],
    '∇∇': ['Double Del (∇∇)', 'Del Del Syntax:         dop self-reference (recursion)\n\n      pow ← {⍵=0:⍺ ⋄ (⍺⍺ ⍺)(⍺⍺ ∇∇)⍵-1}\n      3 (2∘×pow) 4\n48'],
    "''": ["Quotes ('')", "Character vector, or scalar if there is one character:\n\n      ⍴ 'APL'\n3\n\nA quote inside is doubled:\n\n      'it''s'\nit's"],
    ':': ['Colon (:)', "Label in a tradfn or tradop:\n\n    next: n ← n-1\n    → (n>0)/next\n\nGuard in a dfn or dop:\n\n      sign ← {⍵<0:'negative' ⋄ 'positive'}\n      sign ¯3\nnegative"],
    '::': ['Double Colon (::)', "Error guard in a dfn or dop:\n\n      recip ← {11::'none' ⋄ ÷⍵}\n      recip 4\n0.25\n      recip 0\nnone\n\nThe error numbers to catch are on the left.\n0 stands for any error."],
    '[;]': brackets,
    '[⋄]': brackets,
    '[]': brackets,
    '(⋄)': parentheses,
    '(:)': parentheses,
    '()': parentheses,
  };

  // Groups are in order of priority: a narrow ribbon shows less of the later ones. Primary items
  // stay visible longest; there are at most as many as the ribbon has rows. The icon and the short
  // name stand for a group that has no room for its labels.
  const tabs = [{
    name: 'Glyphs',
    groups: [{
      name: 'Arithmetic',
      icon: '+',
      short: 'Arith',
      primary: [
        fn('Plus', '+', 'Conj'),
        fn('Minus', '-', 'Neg'),
        fn('Times', '×', 'Sign'),
        fn('Divide', '÷', 'Recip'),
      ],
      secondary: [
        fn('Mod', '|', 'Abs'),
        fn('Max', '⌈', 'Ceil'),
        fn('Min', '⌊', 'Floor'),
        fn('Circ', '○', 'π ×'),
        fn('GCD', '∨'),
        fn('LCM', '∧'),
      ],
    }, {
      name: 'Algebra',
      icon: '*',
      short: 'Alg',
      primary: [
        fn('Power', '*', 'Exp'),
        fn('Log', '⍟', 'Ln'),
        fn('Binom', '!', 'Fact'),
        fn('Deal', '?', 'Roll'),
      ],
      secondary: [
        fn('Decode', '⊥'),
        fn('Encode', '⊤'),
        fn('', '⍉', 'Transp'),
        fn('Mat div', '⌹', 'Mat inv'),
        fn('Mat mult', '+.×'),
        fn('Root', '*∘÷⍨'),
      ],
    }, {
      name: 'Logic',
      icon: '∧',
      short: 'Logic',
      primary: [
        fn('', '~', 'NOT'),
        fn('AND', '∧'),
        fn('OR', '∨'),
        fn('XOR', '≠'),
      ],
      secondary: [
        fn('NAND', '⍲'),
        fn('NOR', '⍱'),
        fn('XNOR', '='),
        fn('IMPLY', '≤'),
        fn('CIMPLY', '≥'),
        fn('NIMPLY', '>'),
        fn('CNIMPLY', '<'),
      ],
    }, {
      name: 'Comparison',
      icon: '=',
      short: 'Comp',
      primary: [
        fn('Less', '<'),
        fn('Greater', '>'),
        fn('Equal', '='),
        fn('Not Eq', '≠'),
      ],
      secondary: [
        fn('Match', '≡'),
        fn('Not match', '≢'),
        fn('Less or eq', '≤'),
        fn('Greater or eq', '≥'),
      ],
    }, {
      name: 'Structure',
      icon: '⍴',
      short: 'Struct',
      primary: [
        fn('Reshape', '⍴', 'Shape'),
        fn('Catenate', ',', 'Ravel'),
        fn('Take', '↑', 'Mix'),
        fn('Drop', '↓', 'Split'),
      ],
      secondary: [
        fn('', '≢', 'Tally'),
        fn('Cat first', '⍪', 'Table'),
        fn('', '∊', 'Enlist'),
        fn('Rotate', '⌽', 'Reverse'),
        fn('Rot first', '⊖', 'Rev first'),
        fn('Re-axis', '⍉', 'Transp'),
        fn('', '≡', 'Depth'),
        fn('Part encl', '⊂', 'Enclose'),
        fn('Partition', '⊆', 'Nest'),
      ],
    }, {
      name: 'Selection',
      icon: '⊃',
      short: 'Select',
      primary: [
        fn('Index', '⌷'),
        fn('Pick', '⊃', 'First'),
        fn('Replicate', '/'),
        fn('Repl first', '⌿'),
      ],
      secondary: [
        fn('Expand', '\\'),
        fn('Exp first', '⍀'),
        fn('Left', '⊣', 'Same'),
        fn('Right', '⊢', 'Same'),
        fn('Index', '[;]'),
      ],
    }, {
      name: 'Sets',
      icon: '∪',
      short: 'Sets',
      primary: [
        fn('Without', '~'),
        fn('Intersect', '∩'),
        fn('Union', '∪', 'Unique'),
        fn('', '≠', 'Uniq mask'),
      ],
      secondary: [],
    }, {
      name: 'Search & Order',
      icon: '⍳',
      short: 'Order',
      primary: [
        fn('Index of', '⍳', 'Indices'),
        fn('Member', '∊'),
        fn('Interval', '⍸', 'Where'),
        fn('Find', '⍷'),
      ],
      secondary: [
        fn('Grades up', '⍋', 'Grade up'),
        fn('Grades down', '⍒', 'Grade down'),
        fn('Sorts up', '⊂⍤⍋⍛⌷', 'Sort up'),
        fn('Sorts down', '⊂⍤⍒⍛⌷', 'Sort down'),
      ],
    }, {
      name: 'Combinators',
      icon: '∘',
      short: 'Comb',
      primary: [
        op('⍤', 'Atop'),
        op('⍥', 'Over'),
        op('∘', 'Beside'),
        op('⍛', 'Behind'),
      ],
      secondary: [],
    }, {
      name: 'Function Application',
      icon: '⍨',
      short: 'Func',
      primary: [
        op('∘', 'Bind'),
        op('⍨', 'Const/Commute'),
        op('/', 'Reduce'),
        op('⌿', 'Reduce first'),
      ],
      secondary: [
        op('\\', 'Scan'),
        op('⍀', 'Scan first'),
        op('@', 'At'),
        op('&', 'Spawn'),
        op('⍠', 'Variant'),
        op('⌶', 'I-beam'),
      ],
    }, {
      name: 'Iteration',
      icon: '⍣',
      short: 'Iter',
      primary: [
        op('¨', 'Each'),
        op('⍤', 'Rank'),
        op('⍣', 'Power'),
        op('.', 'Inner prod'),
      ],
      secondary: [
        op('⌸', 'Key'),
        op('⌺', 'Stencil'),
        op('∘.', 'Outer prod'),
        op('[]', 'Axis'),
      ],
    }, {
      name: 'Execution',
      icon: '⋄',
      short: 'Exec',
      primary: [
        op('⋄', 'Statement sep'),
        op('⍝', 'Comment'),
        op('⎕', 'Eval input/stdout'),
        op('⍞', 'stdin/stderr'),
      ],
      secondary: [
        fn('', '⍎', 'Execute'),
        op('→', 'Branch'),
        op(':', 'Label'),
        op('#', 'Root'),
        op('##', 'Parent'),
        op('()', 'Precede'),
      ],
    }, {
      name: 'Values',
      icon: '←',
      short: 'Vals',
      primary: [
        op('←', 'Assign'),
        op('¯', 'Negative'),
        op('⍬', 'Empty num vec'),
        fn('', '⍕', 'Format'),
      ],
      secondary: [
        fn('', '⌷', 'Materialise'),
        op("''", 'Char vec'),
        since(ARRAY_NOTATION, op('[⋄]', 'High-rank')),
        since(ARRAY_NOTATION, op('(⋄)', 'Vector')),
        since(ARRAY_NOTATION, op('(:)', 'Namespace')),
      ],
    }, {
      name: 'Dfns & Dops',
      icon: '{}',
      short: 'Dfns',
      primary: [
        op('{}', 'Dfn/dop'),
        op('⍺', 'Left arg'),
        op('⍵', 'Right arg'),
        op(':', 'Guard'),
      ],
      secondary: [
        op('∇', 'Recur fn'),
        op('⍺⍺', 'Left op'),
        op('⍵⍵', 'Right op'),
        op('::', 'Err guard'),
        op('∇∇', 'Recur op'),
      ],
    }],
  }];

  // The tooltip of an item, as [title, text]. tips: D.lb.tips, which hold the interpreter's own
  // texts once it has sent them; version: the interpreter's, if it is known.
  const tip = (item, tips, version) => {
    const own = TIPS[item.text];
    if (typeof own === 'function') return own(isFrom(ARRAY_NOTATION, version));
    return own || tips[item.text] || [item.text, ''];
  };

  // The groups without the items that need a glyph or a version the interpreter lacks, and
  // without the groups this empties. bundled: the glyphs of Ride's own language bar; supported:
  // those of the interpreter's; version: the interpreter's, if it is known. Only a bundled glyph
  // can be missing, as no language bar lists the others.
  const available = (groups, bundled, supported, version) => {
    const has = (item) => isFrom(item.since || 0, version)
      && [...item.text].every((c) => supported.includes(c) || !bundled.includes(c));
    return groups
      .map((g) => ({ ...g, primary: g.primary.filter(has), secondary: g.secondary.filter(has) }))
      .filter((g) => g.primary.length || g.secondary.length);
  };

  // How much of a group is shown, from most to least:
  //   full      every item with its labels
  //   labelled  the primary items with their labels
  //   compact   its icon and short name
  const LEVELS = ['full', 'labelled', 'compact'];

  // The level of each group such that all fit in room, or 'compact' for all if they cannot.
  // widths: per group, its width at each level.
  const fit = (widths, room) => {
    const levels = widths.map(() => LEVELS[0]);
    let total = widths.reduce((sum, w) => sum + w[LEVELS[0]], 0);
    LEVELS.slice(1).forEach((level, k) => {
      for (let i = widths.length - 1; i >= 0 && total > room; i -= 1) {
        total += widths[i][level] - widths[i][LEVELS[k]];
        levels[i] = level;
      }
    });
    return levels;
  };

  // A ribbon whose compact groups do not fit scrolls. In what follows, widths are those of its
  // groups, room is the width they are seen through and at is how far it is scrolled.
  const PIXEL = 1; // widths have fractions, scroll positions need not
  const furthest = (widths, room) => Math.max(0, widths.reduce((sum, w) => sum + w, 0) - room);

  // The ends that the ribbon can be scrolled towards.
  const ends = (widths, room, at) => ({
    left: at >= PIXEL, right: at <= furthest(widths, room) - PIXEL,
  });

  // How far the ribbon is scrolled after a click on the button at its right (step 1) or left
  // (step -1) end. The last group in view at that end, even if only in part, becomes the first at
  // the other end. button: the width of a button, which covers the ribbon while its end can be
  // scrolled towards.
  const scrolled = (widths, room, button, at, step) => {
    const lefts = widths.map((_, i) => widths.slice(0, i).reduce((sum, w) => sum + w, 0));
    const rights = widths.map((w, i) => lefts[i] + w);
    const max = furthest(widths, room);
    const covered = ends(widths, room, at);
    if (step > 0) {
      const edge = at + room - (covered.right ? button : 0);
      const target = (i) => (i < widths.length ? lefts[i] - button : max);
      const last = lefts.filter((x) => x < edge - PIXEL).length - 1;
      return Math.min(max, target(target(last) < at + PIXEL ? last + 1 : last));
    }
    const edge = at + (covered.left ? button : 0);
    const target = (i) => (i >= 0 ? rights[i] - room + button : 0);
    const first = rights.filter((x) => x <= edge + PIXEL).length;
    return Math.max(0, target(target(first) > at - PIXEL ? first - 1 : first));
  };

  // Where a tooltip of some width goes so that it does not cover a box: to its right, else to its
  // left, else below it. room: the width of the page.
  const beside = (box, width, room) => {
    if (box.right + width <= room) return { left: box.right, top: box.top };
    if (box.left >= width) return { left: box.left - width, top: box.top };
    return { left: box.left, top: box.bottom };
  };

  // The items of a group that the ribbon does not show.
  const foldOut = (group, level) => {
    if (level === 'full') return [];
    return level === 'labelled' ? group.secondary : [...group.primary, ...group.secondary];
  };

  const QUOTES = "''";
  const isPair = (text) => [QUOTES, '()', '[]', '{}'].includes(text);
  // Whether an item goes around the selected text: a pair, or a pair with a separator inside.
  const encloses = (text) => isPair(text) || ['[;]', '[⋄]', '(⋄)', '(:)'].includes(text);

  // What typing an item over the selected text gives. from and to are the offsets in it between
  // which the text is then selected; they are equal for a caret.
  const typed = (item, selection) => {
    if (!encloses(item)) return { text: item, from: item.length, to: item.length };
    const quoted = item === QUOTES ? selection.replaceAll("'", QUOTES) : selection;
    const inside = quoted + item.slice(1, -1);
    return { text: item[0] + inside + item.slice(-1), from: 1, to: 1 + inside.length };
  };

  const api = {
    LEVELS, tabs, tip, available, fit, ends, scrolled, beside, foldOut, isPair, encloses, typed,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.D.ribbonCore = api;
}(typeof window !== 'undefined' ? window : {}));
