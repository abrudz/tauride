// A jQuery-shaped `$` over cheerio, with the event and focus behaviour src/menu.js needs
// (delegated handlers, bubbling, return false, focus). It is a stand-in for the browser's
// DOM, not for the code under test.
// eslint-disable-next-line import/no-extraneous-dependencies -- cheerio is a dev dependency
const cheerio = require('cheerio');

function createJQuery() {
  const doc = cheerio.load('<html><body></body></html>');
  const proto = Object.getPrototypeOf(doc('body'));
  const handlers = [];
  let focused = null;

  proto.on = function on(types, selector, fn) {
    const delegated = typeof selector === 'string';
    const callback = delegated ? fn : selector;
    this.each((_, node) => types.split(' ').forEach((x) => {
      const [type, namespace] = x.split('.');
      handlers.push({
        node, type, namespace, selector: delegated ? selector : null, callback,
      });
    }));
    return this;
  };
  // Without an argument, removes all handlers; otherwise those of a namespace such as '.menu'.
  proto.off = function off(namespace) {
    this.each((_, node) => {
      for (let i = handlers.length - 1; i >= 0; i -= 1) {
        const h = handlers[i];
        if (h.node === node && (!namespace || `.${h.namespace}` === namespace)) handlers.splice(i, 1);
      }
    });
    return this;
  };
  ['keydown', 'mousedown', 'mouseup', 'click'].forEach((type) => {
    proto[type] = function bind(fn) { return this.on(type, fn); };
  });
  proto.focus = function focus() {
    const [first] = this;
    if (first) focused = first;
    return this;
  };
  proto.prependTo = function prependTo(selector) { doc(selector).prepend(this); return this; };

  const documentObject = { nodeType: 9 };
  const $ = (arg) => {
    if (arg === ':focus') return focused ? doc(focused) : doc([]);
    if (arg === documentObject) return doc(doc.root());
    return doc(arg);
  };

  const ancestry = (node) => {
    const chain = [];
    for (let n = node; n; n = n.parent) chain.push(n);
    return chain;
  };
  // Dispatches a DOM-like event at `target`, bubbling to the root. A handler that returns
  // false stops propagation.
  function dispatch(target, type, props = {}) {
    const chain = ancestry(target);
    const calls = [];
    chain.forEach((current, i) => {
      handlers.filter((x) => x.node === current && x.type === type).forEach((h) => {
        const targets = h.selector
          ? chain.slice(0, i).filter((el) => doc(el).is(h.selector))
          : [current];
        targets.forEach((el) => calls.push([h, el]));
      });
    });
    return !calls.some(([h, el]) => h.callback({
      type, target, currentTarget: el, ...props,
    }) === false);
  }

  return {
    $,
    document: documentObject,
    doc,
    dispatch,
    focused: () => focused,
    // The sequence a browser produces for a primary-button click on an element.
    // The menu stylesheet shows a .m-box only while its .m-sub is .m-open, so an element
    // that a mousedown handler hides never receives the mouseup and click.
    click(node) {
      const shown = () => ancestry(node)
        .every((el) => !doc(el).is('.m-box') || doc(el.parent).hasClass('m-open'));
      // A handler that returns false on mousedown also prevents the focus change.
      if (dispatch(node, 'mousedown') !== false) focused = node;
      ['mouseup', 'click'].every((type) => {
        if (!shown()) return false;
        dispatch(node, type);
        return true;
      });
    },
    // A key press goes to the focused element (or the body when nothing has focus).
    press(key) { return dispatch(focused || doc('body')[0], 'keydown', { key }); },
  };
}

module.exports = { createJQuery };
