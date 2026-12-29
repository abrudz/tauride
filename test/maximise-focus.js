const test = require('ava');
const { tfw, click, keys } = require('./_utils');
const { tauriOnly } = require('./_target');

// WebKit sends no blur event for a focused element that is moved in the document, as a pane is
// when it is maximised or restored. Monaco does nothing on focus() while it counts itself focused.
tfw.init({ src: 'se', interpreter: true });

const WAIT = { timeout: 10000, interval: 50 };

const ready = (c) => c.waitUntil(() => c.execute(
  () => D.ide.promptType === 1
    && !D.ide.inputOperation // a line that was sent and that the interpreter has not started on
    && !D.ide.pending.length && D.ide.quiescent(),
), { ...WAIT, timeoutMsg: 'no prompt' });
const exec = async (c, line) => {
  await ready(c);
  await c.execute((x) => D.ide.exec([`      ${x}`], 0), line);
};
// The pane that holds the keyboard focus: the name of an editor or tracer, or 'session'. An editor
// in a floating window has no dom here.
const holder = (c) => c.execute(() => {
  const w = Object.values(D.ide.wins).find((x) => x.dom && x.dom.contains(document.activeElement));
  return w ? w.name || 'session' : null;
});
const focused = (c, name, timeout = WAIT.timeout) => c.waitUntil(
  async () => await holder(c) === name,
  { ...WAIT, timeout, timeoutMsg: `${name} did not get the focus` },
);
const edit = async (c, name) => {
  await exec(c, `)ED ${name}`);
  await focused(c, name);
};
const text = (c, name) => c.execute((n) => {
  const w = Object.values(D.ide.wins).find((x) => (n === 'session' ? !x.id : x.name === n && !x.tc));
  const model = w.me.getModel();
  return model.getLineContent(model.getLineCount()).trim();
}, name);
// Clicks in the middle of a pane, once the layout has given it its place.
const clickIn = async (c, name) => {
  let last;
  let at;
  await c.waitUntil(async () => {
    at = await c.execute((n) => {
      const w = Object.values(D.ide.wins)
        .find((x) => (n === 'session' ? !x.id : x.name === n && !x.tc));
      const r = w.me.getDomNode().getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, name);
    const same = last === JSON.stringify(at);
    last = JSON.stringify(at);
    return same;
  }, { ...WAIT, interval: 200 });
  await click(c, at);
};
const isMaximised = (c) => c.execute(() => !!D.ide.gl._maximisedItem);
const maximise = async (c) => {
  await click(c, await c.execute(() => {
    const r = [...document.querySelectorAll('.lm_maximise')]
      .find((x) => x.offsetWidth).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }));
  await c.waitUntil(() => isMaximised(c), WAIT);
};
// Typed text goes to the pane, after what its last line holds.
const takesKeys = async (t, c, name, typed) => {
  const before = await text(c, name);
  await keys(c, typed);
  try {
    await c.waitUntil(async () => await text(c, name) === `${before}${typed}`, { timeout: 3000, interval: 50 });
  } catch { /* the assertion reports what is there */ }
  t.is(await text(c, name), `${before}${typed}`, `typed text goes to ${name}`);
};

// On macOS the app gives the keyboard back to the last used window half a second after the
// session page has started (src/ide.js), which restores a maximised pane. A timer as long that is
// set later fires later.
test.beforeEach(async (t) => {
  await t.context.app.client.execute(async () => {
    if (!D.mac) return;
    await new Promise((resolve) => { setTimeout(resolve, 500); });
    if (D.wm) await D.wm.main().isFocused(); // the app asks this before it moves the focus
  });
});

test('one click gives an editor the keyboard after a tracer restored it from maximised', async (t) => {
  const c = t.context.app.client;
  await exec(c, "⎕FX 'Foo' 'a←1' 'b←2'");
  await exec(c, "1 ⎕STOP 'Foo'");
  await edit(c, 'Aaa');
  await maximise(c);
  await exec(c, 'Foo');
  await c.waitUntil(() => c.execute(() => Object.values(D.ide.wins).some((w) => w.tc)), WAIT);
  await focused(c, 'session');
  t.false(await isMaximised(c), 'the layout is restored');
  await clickIn(c, 'Aaa');
  await takesKeys(t, c, 'Aaa', 'xyz');
  t.is(await text(c, 'session'), '', 'and not to the session');
});

test('one click gives an editor the keyboard after the session restored it from maximised', async (t) => {
  const c = t.context.app.client;
  await edit(c, 'Aaa');
  await maximise(c);
  await c.execute(() => D.ide.wins[0].focus());
  await focused(c, 'session');
  t.false(await isMaximised(c), 'the layout is restored');
  await clickIn(c, 'Aaa');
  await takesKeys(t, c, 'Aaa', 'xyz');
});

test('one click gives a maximised session the keyboard after an editor restored it', async (t) => {
  const c = t.context.app.client;
  await edit(c, 'Aaa');
  await clickIn(c, 'session');
  await focused(c, 'session');
  await c.execute(() => D.commands.ZM(D.ide.wins[0].me));
  await c.waitUntil(() => isMaximised(c), WAIT);
  // ZM gives the focus back after a delay, and would take it from an editor that opens sooner.
  await focused(c, 'session');
  await edit(c, 'Bbb');
  t.false(await isMaximised(c), 'the layout is restored');
  await clickIn(c, 'session');
  await takesKeys(t, c, 'session', 'xyz');
});

for (const name of ['Aaa', 'session']) {
  const pane = name === 'Aaa' ? 'editor' : name;
  test(`typing goes on in the ${pane} when ZM maximises and restores it`, async (t) => {
    const c = t.context.app.client;
    await edit(c, 'Aaa');
    await clickIn(c, name);
    await focused(c, name);
    for (const [typed, on] of [['abc', true], ['def', false]]) {
      await c.execute((n) => {
        D.commands.ZM(Object.values(D.ide.wins).find((x) => (n === 'session' ? !x.id : x.name === n)).me);
      }, name);
      await c.waitUntil(async () => await isMaximised(c) === on, WAIT);
      // The assertion reports a focus that does not arrive.
      await focused(c, name, 2000).catch(() => {});
      t.is(await holder(c), name, `the ${name} keeps the focus when ${on ? 'maximised' : 'restored'}`);
      await takesKeys(t, c, name, typed);
    }
  });
}

test('one click gives a maximised session the keyboard after a panel that opened restored it', async (t) => {
  const c = t.context.app.client;
  await edit(c, 'Aaa');
  await clickIn(c, 'session');
  await focused(c, 'session');
  await c.execute(() => D.commands.ZM(D.ide.wins[0].me));
  await c.waitUntil(() => isMaximised(c), WAIT);
  await focused(c, 'session'); // ZM gives the focus back after a delay
  await c.execute(() => { D.prf.threads(1); });
  await focused(c, 'Aaa'); // the editor used last
  t.false(await isMaximised(c), 'the layout is restored');
  await clickIn(c, 'session');
  await takesKeys(t, c, 'session', 'xyz');
});

// A window without the system focus sends no blur event either.
tauriOnly(test, 'floating windows')('a maximised session gets the focus back from an editor in a floating window', async (t) => {
  const c = t.context.app.client;
  await clickIn(c, 'session');
  await focused(c, 'session');
  await c.execute(() => { D.prf.floating(1); });
  await exec(c, ')ED Aaa');
  await c.waitUntil(() => c.execute(
    () => Object.values(D.ide.wins).some((w) => w.bwId) && !document.hasFocus(),
  ), { ...WAIT, timeoutMsg: 'the floating window did not take the focus' });
  await c.execute(() => D.commands.ZM(D.ide.wins[0].me));
  await c.waitUntil(() => isMaximised(c), WAIT);
  await focused(c, 'session');
  await c.execute(() => D.ide.wins[0].focus());
  await focused(c, 'session', 2000).catch(() => {});
  t.false(await isMaximised(c), 'the layout is restored');
  t.is(await holder(c), 'session', 'the session has the focus');
});
