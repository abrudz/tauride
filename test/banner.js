const test = require('ava');
const { Key } = require('webdriverio');
const { tfw, keys } = require('./_utils');

tfw.init({ src: 'se', interpreter: true });

const timeout = 10000;

// Fills the Session, after a banner line of its own, as the interpreter can write other text before
// the banner on the same line. With bannerDone at 0 it is then as it is when the log has arrived
// and no prompt since.
const start = async (c) => {
  await c.execute(() => {
    D.spawned = 1;
    D.ide.wins[0].me.focus();
    const { handlers } = D.ide;
    const { SetPromptType } = handlers;
    window.bannerPrompts = 0;
    handlers.SetPromptType = (x) => { window.bannerPrompts += 1; SetPromptType(x); };
    D.ide.exec(["      ⎕←'Dyalog APL' ⋄ ⍪⍳200"], 0);
  });
  // The prompt type is 1 all the time, as the interpreter reports no other for a quick line. The
  // prompt after the output is still to come when the output has arrived.
  await c.waitUntil(() => c.execute(() => {
    const { me } = D.ide.wins[0];
    return window.bannerPrompts > 0 && (D.ide.promptType === 1 && D.ide.quiescent())
      && me.getModel().getLinesContent().some((l) => l.trim() === '200');
  }), { timeout, timeoutMsg: 'the Session was not filled' });
};

test('the prompt after the log shows the banner at the top', async (t) => {
  const c = t.context.app.client;
  await start(c);
  // Laying the panes out at start-up can scroll the Session to its end again right after this.
  const shown = await c.execute(() => new Promise((done) => {
    const { me } = D.ide.wins[0];
    const timer = setTimeout(() => done(false), 5000);
    me.onDidScrollChange(() => {
      const [{ startLineNumber }] = me.getVisibleRanges();
      if (!/^Dyalog APL/.test(me.getModel().getLineContent(startLineNumber))) return;
      clearTimeout(timer);
      done(true);
    });
    D.ide.bannerDone = 0;
    D.ide.handlers.SetPromptType({ type: 1 });
  }));
  t.true(shown);
});

test('a line run before the prompt after the log keeps its result in view', async (t) => {
  const c = t.context.app.client;
  await start(c);
  await c.execute(() => { D.ide.bannerDone = 0; });
  await keys(c, '1200+2');
  await keys(c, Key.Enter);
  await c.waitUntil(() => c.execute(() => (D.ide.promptType === 1 && D.ide.quiescent())
    && D.ide.wins[0].me.getModel().getLinesContent().includes('1202')), {
    timeout, timeoutMsg: 'the line was not run',
  });
  // The banner is shown by a timer.
  const below = await c.execute(async () => {
    await new Promise((done) => { setTimeout(done, 200); });
    const { me } = D.ide.wins[0];
    return me.getModel().getLineCount() - me.getVisibleRanges().at(-1).endLineNumber;
  });
  t.is(below, 0, 'the lines below the view');
  await c.execute(() => { D.ide.handlers.ReplyGetLog({ result: ['a late log'] }); });
  t.is(await c.execute(() => D.ide.bannerDone), 1, 'a log that arrives later does not bring the banner back');
});
