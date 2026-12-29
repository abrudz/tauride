// 3500⌶ pages: in windows, in a pane beside the Session, or as boxes in its log.
// The pages are the interpreter's, which is not trusted. In the session window
// each is therefore in a sandboxed frame (html_frame.html) that has no access to Ride.
{
  const pages = new Set();
  const KEPT = 50; // the greatest number of boxes, and of windows with one page each
  const SHARED_FILE = 'ib3500.html';
  const randomName = () => [...crypto.getRandomValues(new Uint8Array(16))]
    .map((x) => x.toString(16).padStart(2, '0')).join('');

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
    const token = randomName();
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
      dom,
      frame,
      html,
      token,
      onHeight,
      onKey() {}, // gets the keys pressed in the page
      close() { pages.delete(page); dom.remove(); },
    };
    pages.add(page);
    return page;
  };

  // The windows that show one page each, oldest first.
  const windows = new Set();
  const keepWindow = (w) => {
    // A browser does not tell when the user closes a window.
    windows.forEach((x) => x.closed && windows.delete(x));
    windows.add(w);
    if (windows.size <= KEPT) return;
    const [oldest] = windows;
    windows.delete(oldest);
    oldest.close();
  };

  // A window of the desktop app that shows html from the file name.
  const openNative = (name, html, title) => {
    const fs = nodeRequire('fs');
    const path = nodeRequire('path');
    // In the config directory: the temp directory is shared between users on Linux.
    const file = path.join(D.el.app.getPath('userData'), name);
    const remove = () => fs.existsSync(file) && fs.rmSync(file, { force: true });
    remove();
    fs.writeFileSync(file, `<?xml version="1.0" encoding="UTF-8"?>${html}`, { encoding: 'utf8', mode: 0o600 });
    const url = `file://${file}`;
    let w = name === SHARED_FILE ? D.ide.w3500 : null;
    if (w) {
      w.navigate(url);
    } else {
      w = D.wm.create({
        width: 800,
        height: 500,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
        },
      }, url);
    }
    w.setTitle(title || '3500 I-beam');
    return { w, remove };
  };

  // Pages that wait for a window of their own, oldest first. The windows open one at a
  // time, as those that a loop asks for together would all open before any could close.
  const waiting = [];
  let opening;
  const openWaiting = () => {
    if (opening || !waiting.length) return;
    const [html, title] = waiting.shift();
    const { w, remove } = openNative(`ib3500-${randomName()}.html`, html, title);
    // The file goes at once, as the session can end before the window has closed.
    const kept = { close() { w.close(); remove(); } };
    keepWindow(kept);
    w.onClosed(() => { windows.delete(kept); remove(); });
    opening = true;
    w.ready.then(() => { opening = false; openWaiting(); });
  };

  const showNativeWindow = (html, title, alone) => {
    if (alone) {
      waiting.push([html, title]);
      waiting.splice(0, waiting.length - KEPT);
      openWaiting();
      return;
    }
    const { ide } = D;
    const { w } = openNative(SHARED_FILE, html, title);
    if (ide.w3500 === w) return;
    ide.w3500 = w;
    w.onClosed(() => { if (ide.w3500 === w) delete ide.w3500; });
  };

  const showBrowserWindow = (html, title, alone) => {
    const { ide } = D;
    let w = alone ? null : ide.w3500;
    if (w && !w.closed) {
      w.focus();
    } else {
      w = window.open('empty.html', alone ? '_blank' : '3500 I-beam', 'width=800,height=500');
      if (!w) {
        toastr.warning('The browser blocked the window. Allow pop-ups for this page to see it.', 'HTML output');
        return;
      }
      if (alone) keepWindow(w); else ide.w3500 = w;
    }
    const show = () => {
      w.document.body.innerHTML = html;
      w.document.title = title || '3500⌶';
    };
    // The window has a title element once empty.html has loaded.
    if (w.document.querySelector('title')) show(); else w.onload = show;
  };

  D.closeHtmlWindows = () => {
    waiting.length = 0;
    D.ide.w3500 && D.ide.w3500.close();
    windows.forEach((w) => w.close());
  };

  // Shows html in a window of its own if alone, else in the one window for all other pages.
  D.showHtmlWindow = (...args) => (D.el ? showNativeWindow : showBrowserWindow)(...args);

  // A page asks for its HTML each time its frame is loaded.
  window.addEventListener('message', (e) => {
    const page = e.source && [...pages].find((x) => x.frame.contentWindow === e.source);
    if (!page || !e.data) return;
    const {
      ready, height, gone, key,
    } = e.data;
    if (ready === page.token) e.source.postMessage({ html: page.html }, '*');
    else if (gone) page.onHeight(Infinity);
    else if (height > 0) page.onHeight(height);
    else if (key && document.activeElement === page.frame) page.onKey(key);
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
      this.remove(this.boxes.slice(0, -KEPT));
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
