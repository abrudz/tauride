const test = require('ava');
const { tfw } = require('./_utils');

tfw.init({ src: 'se', interpreter: true });

const SCHEMES = ['Dyalog Light', 'Dyalog Dark', 'Default', 'Francisco Goya', 'Albrecht Dürer', 'Dracula', 'New Moon', 'Nord'];

const chooseScheme = (c, name) => c.execute((x) => {
  D.prf.colourSchemeFollowSystem(0);
  D.prf.colourScheme(x);
}, name);

const openSuggestions = async (c) => {
  await c.execute(() => {
    D.prf.prefixKey('`');
    const { me } = D.ide.wins[0];
    me.focus();
    me.trigger('keyboard', 'type', { text: '`' });
  });
  await c.waitUntil(() => c.execute(() => !!document.querySelector('.suggest-widget.visible .monaco-list-row.focused')), {
    timeout: 10000, timeoutMsg: 'no list of suggestions',
  });
};

// The contrast ratios of WCAG between parts of the selected suggestion and its background.
const contrasts = (c) => c.execute(() => {
  const row = document.querySelector('.suggest-widget.visible .monaco-list-row.focused');
  const parse = (x) => { const [r, g, b, a = 1] = x.match(/[\d.]+/g).map(Number); return { rgb: [r, g, b], a }; };
  // The background of an element, over those of the elements around it.
  const background = (e) => {
    if (!e) return [255, 255, 255];
    const { rgb, a } = parse(getComputedStyle(e).backgroundColor);
    if (a === 1) return rgb;
    const under = background(e.parentElement);
    return rgb.map((x, i) => x * a + under[i] * (1 - a));
  };
  const luminance = (rgb) => {
    const [r, g, b] = rgb.map((x) => x / 255)
      .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (e, pseudo) => {
    const [a, b] = [parse(getComputedStyle(e, pseudo).color).rgb, background(row)].map(luminance);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };
  return {
    text: contrast(row.querySelector('.label-name')),
    icon: contrast(row.querySelector('.codicon'), '::before'),
    typed: contrast(row.querySelector('.highlight')),
  };
});

test('the text and the icon of the selected suggestion are readable in every built-in colour scheme', async (t) => {
  const c = t.context.app.client;
  await openSuggestions(c);
  for (const name of SCHEMES) {
    await chooseScheme(c, name);
    const { text, icon } = await contrasts(c);
    t.true(text >= 4.5, `the text has a contrast of ${text.toFixed(1)} in ${name}`);
    t.true(icon >= 4.5, `the icon has a contrast of ${icon.toFixed(1)} in ${name}`);
  }
});

test('the typed characters in the selected suggestion are readable in every built-in colour scheme', async (t) => {
  const c = t.context.app.client;
  await openSuggestions(c);
  for (const name of SCHEMES) {
    await chooseScheme(c, name);
    const { typed } = await contrasts(c);
    t.log(`${name}: ${typed.toFixed(1)}`);
    t.true(typed >= 4.5, `the typed characters have a contrast of ${typed.toFixed(1)} in ${name}`);
  }
});

test('the selected suggestion is readable in a light colour scheme with a dark background for it', async (t) => {
  const c = t.context.app.client;
  await openSuggestions(c);
  await c.execute(() => D.prf.colourSchemes([
    { name: 'Mine', theme: 'light', styles: 'norm=fg:#232222,bg:#ffffff,bgo:1 acsl=bg:#1c516e,bgo:1' },
  ]));
  await chooseScheme(c, 'Mine');
  const { text, icon, typed } = await contrasts(c);
  t.true(Math.min(text, icon, typed) >= 4.5, `the contrasts are ${[text, icon, typed].map((x) => x.toFixed(1))}`);
});
