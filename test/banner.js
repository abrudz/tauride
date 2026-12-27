const test = require('ava');
const { Key } = require('webdriverio');
const { tfw, keys } = require('./_utils');

tfw.init({ src: 'se', interpreter: true });

const timeout = 10000;

// Fills the Session, and leaves it as it is when the log has arrived and no prompt since.
const start = async (c) => {
  await c.execute(() => {
    D.spawned = 1;
    D.ide.wins[0].me.focus();
    D.ide.exec(['      ⍪⍳200'], 0);
  });
  await c.waitUntil(() => c.execute(() => {
    const { me } = D.ide.wins[0];
    return (D.ide.promptType === 1 && D.ide.quiescent()) && me.getModel().getLinesContent().some((l) => l.trim() === '200');
  }), { timeout, timeoutMsg: 'the Session was not filled' });
  await c.execute(() => { D.ide.bannerDone = 0; });
};
// The first line in view, and how many lines are below the view, once the timer that shows
// the banner has fired.
const view = (c) => c.execute(async () => {
  await new Promise((done) => { setTimeout(done, 200); });
  const { me } = D.ide.wins[0];
  return {
    top: me.getModel().getLineContent(me.getVisibleRanges()[0].startLineNumber),
    below: me.getModel().getLineCount() - me.getVisibleRanges().at(-1).endLineNumber,
  };
});

test('the prompt after the log shows the banner at the top', async (t) => {
  const c = t.context.app.client;
  await start(c);
  await c.execute(() => { D.ide.handlers.SetPromptType({ type: 1 }); });
  t.regex((await view(c)).top, /^Dyalog APL/);
});

test('a line run before the prompt after the log keeps its result in view', async (t) => {
  const c = t.context.app.client;
  await start(c);
  await keys(c, '1200+2');
  await keys(c, Key.Enter);
  await c.waitUntil(() => c.execute(() => (D.ide.promptType === 1 && D.ide.quiescent())
    && D.ide.wins[0].me.getModel().getLinesContent().includes('1202')), {
    timeout, timeoutMsg: 'the line was not run',
  });
  const { below } = await view(c);
  t.is(below, 0, 'the lines below the view');
  await c.execute(() => { D.ide.handlers.ReplyGetLog({ result: ['a late log'] }); });
  t.is(await c.execute(() => D.ide.bannerDone), 1, 'a log that arrives later does not bring the banner back');
});
