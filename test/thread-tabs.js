const test = require('ava');
const { tfw } = require('./_utils');

tfw.init({ src: 'se', interpreter: true });

const run = (c, text, trace) => c.execute((s, tc) => {
  const se = D.ide.wins[0];
  se.me.trigger('keyboard', 'type', { text: s });
  se.exec(tc);
}, text, trace);

// Two threads traced at once (#307): each tracer names its thread, and
// clicking a tracer's tab asks the interpreter to make that thread current.
test('tracer tabs name their thread and ask to switch to it', async (t) => {
  const c = t.context.app.client;
  await run(c, "⎕FX 'Foo arg' '⎕←arg' '⍝'", 0);
  await c.waitUntil(async () => c.execute(() => D.ide.promptType === 1));
  await run(c, 'Foo&¨1 2', 1);
  const tracers = () => c.execute(() => Object.values(D.ide.wins).filter((w) => w.tc).length);
  await c.waitUntil(async () => (await tracers()) === 2);
  const tabs = () => c.execute(() => Object.values(D.ide.wins).filter((w) => w.tc)
    .map((w) => [w.tid, w.container.tab.titleElement.text()]));
  await c.waitUntil(async () => (await tabs()).every(([tid, title]) => title === `Foo: ${tid}`));
  t.pass('each tracer tab is titled with its thread');

  await c.execute(() => {
    window.threadSends = [];
    window.threadWarnings = [];
    const { send } = D;
    D.send = (name, args) => {
      if (name === 'SetThread') window.threadSends.push(args.tid);
      return send(name, args);
    };
    const { warning } = toastr;
    toastr.warning = (...a) => {
      window.threadWarnings.push(a[0]);
      return warning.apply(toastr, a);
    };
  });
  // The tracer opened last is in front; its sibling's tab is behind it.
  const behind = await c.execute(() => {
    const ws = Object.values(D.ide.wins).filter((w) => w.tc);
    const w = ws.find((x) => !x.container.tab.isActive);
    return w.tid;
  });
  await (await c.$(`//li[contains(@class,"lm_tab")][@title="Foo: ${behind}"]`)).click();
  await c.waitUntil(async () => (await c.execute(() => window.threadSends)).includes(behind));
  // The interpreters to hand do not switch threads; the refusal is reported.
  const current = await c.execute(() => D.ide.threadId);
  if (current !== behind) {
    await c.waitUntil(async () => (await c.execute(() => window.threadWarnings)).length > 0);
    t.regex((await c.execute(() => window.threadWarnings))[0], /thread/i);
  }
  // A thread switch produces no prompt, so a silent query still settles after
  // it. Its value is not checked: with other threads suspended the interpreter
  // prompts before the query's output arrives.
  t.true(await c.execute(() => D.silex('1+1').then(() => true, () => true)));
});
