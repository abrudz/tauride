const test = require('ava');
const { tfw } = require('./_utils');

tfw.init({ src: 'se', interpreter: true });

const ready = (c) => c.waitUntil(() => c.execute(
  () => D.ide.promptReceived && D.ide.promptType === 1
    && !D.ide.inputOperation // a line that was sent and that the interpreter has not started on
    && !D.ide.pending.length && D.ide.quiescent(),
));
const run = async (c, text) => {
  await ready(c);
  await c.execute((s) => D.ide.exec([`      ${s}`], 0), text);
};
const shows = (c, depth, when) => c.waitUntil(() => c.execute((n) => {
  const rows = [...I.sistack.querySelectorAll('.stack_desc')].map((x) => x.textContent.trim());
  return I.sb_sis.textContent === `⎕SI: ${n}` && rows.length === n;
}, depth), { timeoutMsg: `The stack shown ${when} is not ${depth} deep` });
const quit = (c) => c.execute(() => Object.values(D.ide.wins).find((w) => w.tc).QT());

// The interpreter reports no status after a quit, only the window's change (#317).
test('quitting a function in the tracer updates the stack shown', async (t) => {
  const c = t.context.app.client;
  await c.execute(() => { D.prf.sbar(1); D.prf.sistack(1); });
  await run(c, "⎕FX 'Outer' '⍝' 'a←1'");
  await run(c, "⎕FX 'Inner' '⍝' 'a←''x''+1'");
  await run(c, "2 ⎕STOP 'Outer'");
  await run(c, 'Outer');
  await shows(c, 1, 'at the stop');
  await run(c, 'Inner');
  await shows(c, 2, 'at the error');
  await quit(c); // the tracer moves to the caller: UpdateWindow
  await shows(c, 1, 'after quitting Inner');
  await quit(c); // no caller is left: CloseWindow
  await shows(c, 0, 'after quitting Outer');
  t.pass();
});

test('Refresh threads asks for the stack and threads', async (t) => {
  const c = t.context.app.client;
  await ready(c);
  await c.execute(() => {
    D.prf.threads(1);
    window.statsSent = [];
    const { send } = D;
    D.send = (name, args) => { window.statsSent.push(name); return send(name, args); };
  });
  await c.waitUntil(() => c.execute(() => !!D.ide.threads));
  await c.execute(() => { window.statsSent = []; D.ide.threads.TFR(); });
  await c.waitUntil(() => c.execute(() => ['GetSIStack', 'GetThreads']
    .every((x) => window.statsSent.includes(x))));
  t.pass();
});
