// The latest messages between Ride and the interpreter, for the protocol log. An entry starts with
// a time in milliseconds.
{
  const KEPT = 100;
  const LONGEST = 1005; // of the text after the time
  const start = +new Date();
  const entries = [];
  const listeners = [];
  D.messageLog = {
    add(x) {
      const text = x.length > LONGEST ? `${x.slice(0, LONGEST - 3)}...` : x;
      const entry = `${new Date() - start} ${text}`;
      entries.push(entry);
      if (entries.length > KEPT) entries.shift();
      listeners.forEach((f) => f(entry));
    },
    get: () => [...entries],
    clear() { entries.length = 0; },
    listen(f) { listeners.push(f); },
    unlisten(f) {
      const i = listeners.indexOf(f);
      if (i >= 0) listeners.splice(i, 1);
    },
  };
}
