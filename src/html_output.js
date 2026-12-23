// 3500⌶ pages shown within the session window: in a pane, or as boxes in the
// Session's log. The pages are the interpreter's, which is not trusted, so
// each is in a sandboxed frame (html_frame.html) that has no access to Ride.
{
  const pages = new Set();

  // Browser-only Ride can fetch nothing once the session is connected, so it
  // loads the frame page before that, and that page then opens the frames.
  let opener;
  D.loadHtmlFrame = () => new Promise((resolve) => {
    opener = document.createElement('iframe');
    opener.hidden = true;
    opener.src = 'html_frame.html';
    opener.onload = resolve;
    opener.onerror = resolve;
    document.body.append(opener);
  });

  // A page has the mouse and the keyboard only while the user is in it: from one
  // of the events on dom until the pointer has left and the keyboard is elsewhere.
  const guard = (dom, frame, events) => {
    frame.inert = true;
    // Moving over something else is what shows that the pointer has left. A page
    // of another origin takes its events, which looks like leaving to dom.
    const leave = (e) => {
      if (dom.contains(e.target)) return;
      if (e.type === 'mousemove') dom.classList.remove('active');
      if (dom.classList.contains('active') || document.activeElement === frame) return;
      frame.inert = true;
      ['mousemove', 'focusin'].forEach((x) => document.removeEventListener(x, leave, true));
    };
    dom.addEventListener('mousedown', (e) => e.preventDefault()); // the keyboard stays where it is
    events.forEach((x) => dom.addEventListener(x, () => {
      frame.inert = false;
      dom.classList.add('active');
      ['mousemove', 'focusin'].forEach((y) => document.addEventListener(y, leave, true));
    }));
  };

  // An element that shows html in a frame, which the user enters by one of the
  // events. onHeight gets the height in pixels that the page needs, Infinity if
  // that cannot be known.
  D.htmlPage = (html, title, events, onHeight = () => {}) => {
    const token = [...crypto.getRandomValues(new Uint8Array(16))]
      .map((x) => x.toString(16).padStart(2, '0')).join('');
    const dom = document.createElement('div');
    const frame = document.createElement('iframe');
    // Never allow-same-origin: the page would be one of Ride's own.
    frame.setAttribute('sandbox', 'allow-scripts allow-forms');
    frame.setAttribute('aria-label', title);
    dom.append(frame);
    guard(dom, frame, events);
    if (opener) {
      let filled;
      // A frame that is moved within the document starts again, empty.
      frame.addEventListener('load', () => {
        if (frame.contentWindow === filled) return;
        filled = frame.contentWindow;
        opener.contentWindow.fill(frame, token);
      });
    } else {
      frame.src = `html_frame.html#${token}`;
    }
    const page = {
      dom, frame, html, token, onHeight, close() { pages.delete(page); dom.remove(); },
    };
    pages.add(page);
    return page;
  };

  // A page asks for its HTML each time its frame is loaded.
  window.addEventListener('message', (e) => {
    const page = e.source && [...pages].find((x) => x.frame.contentWindow === e.source);
    if (!page || !e.data) return;
    const { ready, height, gone } = e.data;
    if (ready === page.token) e.source.postMessage({ html: page.html }, '*');
    else if (gone) page.onHeight(Infinity);
    else if (height > 0) page.onHeight(height);
  });

  // Firefox lets an inert frame take the keyboard: the window then loses the
  // focus while its document keeps it, with nothing in it focused.
  let focused;
  document.addEventListener('focusin', (e) => { focused = e.target; });
  window.addEventListener('blur', () => setTimeout(() => {
    if (!pages.size || !focused || !document.hasFocus()) return;
    if (document.activeElement === document.body) focused.focus();
  }));

  // The boxes in the log of the Session se, oldest first.
  D.HtmlBoxes = class {
    constructor(se) {
      this.me = se.me;
      this.boxes = [];
    }

    // The greatest height, which leaves room for a line of output and the prompt.
    limit() {
      const { height, horizontalScrollbarHeight } = this.me.getLayoutInfo();
      const line = this.me.getOption(monaco.editor.EditorOption.lineHeight);
      return Math.max(100, height - horizontalScrollbarHeight - 3 * line);
    }

    // The line above the box, 0 if there is none.
    lineOf(box) {
      const range = box.mark && this.me.getModel().getDecorationRange(box.mark);
      return range ? range.startLineNumber : 0;
    }

    // Changes the zones and keeps the prompt in view if it was.
    change(f) {
      const { me } = this;
      const last = me.getModel().getLineCount();
      const line = me.getOption(monaco.editor.EditorOption.lineHeight);
      const end = me.getTopForLineNumber(last) + line;
      const inView = end <= me.getScrollTop() + me.getLayoutInfo().height + 1;
      me.changeViewZones(f);
      inView && me.revealLine(last);
    }

    size(box) {
      const { contentWidth, verticalScrollbarWidth } = this.me.getLayoutInfo();
      const limit = this.limit();
      const { style } = box.page.frame;
      style.width = `${contentWidth - verticalScrollbarWidth}px`;
      // Measured at the greatest height, so that no scrollbar narrows the page.
      style.height = `${Math.min(limit, box.needed || limit)}px`;
      box.zone.heightInPx = Math.min(limit, box.needed || 0);
      box.zone.afterLineNumber = this.lineOf(box);
    }

    add(html, title, line) {
      const { me } = this;
      const box = { needed: 0 };
      // The wheel scrolls the Session past a box until the box is clicked.
      box.page = D.htmlPage(html, title, ['mousedown'], (height) => {
        if (height === box.needed) return;
        box.needed = height;
        this.size(box);
        this.change((zones) => zones.layoutZone(box.id));
      });
      box.page.dom.className = 'html_box';
      box.zone = { domNode: box.page.dom };
      if (line) {
        const { NeverGrowsWhenTypingAtEdges: stickiness } = monaco.editor.TrackedRangeStickiness;
        [box.mark] = me.getModel().deltaDecorations([], [{
          range: new monaco.Range(line, 1, line, 1), options: { description: 'html-box', stickiness },
        }]);
      }
      this.size(box);
      this.change((zones) => { box.id = zones.addZone(box.zone); });
      this.boxes.push(box);
      this.remove(this.boxes.slice(0, -50));
    }

    remove(boxes) {
      if (!boxes.length) return;
      this.me.changeViewZones((zones) => boxes.forEach((x) => zones.removeZone(x.id)));
      this.me.getModel().deltaDecorations(boxes.map((x) => x.mark).filter(Boolean), []);
      boxes.forEach((x) => x.page.close());
      this.boxes = this.boxes.filter((x) => !boxes.includes(x));
    }

    clear() { this.remove(this.boxes); }

    // The first n lines of the log are about to go.
    truncate(n) { n && this.remove(this.boxes.filter((x) => this.lineOf(x) <= n)); }

    fit() {
      if (!this.boxes.length) return;
      this.boxes.forEach((x) => this.size(x));
      this.change((zones) => this.boxes.forEach((x) => zones.layoutZone(x.id)));
    }
  };
}
