// The status output: messages of the interpreter, in a window of its own (status.html) or in a
// pane.
{
  // Gives an element with a child for each message, which has a colour by its type, what
  // src/diagnostic.js uses of a text area. The page has one selection, which an input takes when it
  // gets the focus, so the element remembers its own.
  const textLines = (element) => {
    let start = 0;
    let end = 0;
    const lines = () => [...element.children];
    const text = () => lines().map((line) => line.textContent).join('\n');
    // Where each message starts in the text.
    const starts = () => {
      let next = 0;
      return lines().map((line) => {
        const at = next;
        next += line.textContent.length + 1;
        return at;
      });
    };
    const place = (offset) => {
      const at = starts();
      const i = at.filter((x) => x <= offset).length - 1;
      if (i < 0) return [element, 0];
      const node = element.children[i].firstChild;
      return node ? [node, Math.min(offset - at[i], node.length)] : [element.children[i], 0];
    };
    const range = (from, to) => {
      const x = document.createRange();
      x.setStart(...place(from));
      x.setEnd(...place(to));
      return x;
    };
    const offset = (node, n) => {
      if (node === element) return n < lines().length ? starts()[n] : text().length;
      const i = lines().findIndex((line) => line.contains(node));
      const { length } = lines()[i].textContent;
      return starts()[i] + (node.nodeType === Node.TEXT_NODE ? n : length * (n > 0));
    };
    const show = () => {
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range(start, end));
    };
    document.addEventListener('selectionchange', () => {
      const selection = window.getSelection();
      const x = selection.rangeCount && selection.getRangeAt(0);
      if (!x || !element.contains(x.commonAncestorContainer)) return;
      start = offset(x.startContainer, x.startOffset);
      end = offset(x.endContainer, x.endOffset);
      element.dispatchEvent(new Event('select'));
    });
    element.addEventListener('focus', () => { if (start !== end) show(); });
    Object.defineProperties(element, {
      value: { get: text },
      selectionStart: { get: () => start },
      selectionEnd: { get: () => end },
    });
    return Object.assign(element, {
      setSelectionRange(from, to) {
        start = from;
        end = to;
        if (document.activeElement === element) show();
      },
      select() {
        element.focus();
        element.setSelectionRange(0, text().length);
      },
      add(x) {
        const line = document.createElement('div');
        line.className = `m t${x.flags}`;
        line.textContent = x.text;
        element.append(line);
      },
      // Where a part of the text is, from the top left corner of the element.
      partPosition(from, to) {
        const box = element.getBoundingClientRect();
        const part = range(from, to).getBoundingClientRect();
        return {
          top: part.top - box.top - element.clientTop + element.scrollTop,
          left: part.left - box.left - element.clientLeft + element.scrollLeft,
          width: part.width,
          height: part.height,
        };
      },
    });
  };

  // Makes an empty element the status output. close() is what Escape does, and clear() what the
  // Clear button does.
  window.createStatusOutput = (root, { close, clear, inPane }) => {
    const field = textLines(document.createElement('div'));
    field.id = 'status';
    field.tabIndex = 0;
    field.setAttribute('role', 'log');
    field.setAttribute('aria-label', 'Status output');
    window.createDiagnosticView(root, field, '<button id=status_clear>Clear</button>');
    root.querySelector('#status_clear').onclick = clear;
    const text = window.createDiagnosticText(root, close, field, inPane);
    field.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        field.select();
      }
    });
    const isAtEnd = () => field.scrollHeight - field.clientHeight - field.scrollTop < 3;
    let scrolledTo = 0;
    let atEnd = true;
    const toEnd = () => {
      field.scrollTop = field.scrollHeight;
      scrolledTo = field.scrollTop;
      atEnd = true;
    };
    // Only scrolling up leaves the end: a field that gets lower is not at its end either, until
    // the observer below is called. A pane that is moved in the document is at the top until
    // restore() is called, which is before the animation frame.
    field.addEventListener('scroll', () => requestAnimationFrame(() => {
      const { scrollTop } = field;
      if (isAtEnd()) atEnd = true; else if (scrollTop < scrolledTo) atEnd = false;
      scrolledTo = scrollTop;
    }));
    new ResizeObserver(() => { if (atEnd) toEnd(); }).observe(field);
    return {
      text,
      add: text.append,
      clear() {
        field.replaceChildren();
        scrolledTo = 0;
        atEnd = true;
        text.replaced();
      },
      // Changes the layout, and stays at the end or at the same message.
      change(f) {
        const top = field.scrollTop;
        const end = isAtEnd() || (atEnd && top >= scrolledTo);
        // At a fractional display scale, less than a pixel of the message above can be in view.
        const first = [...field.children].find((x) => x.offsetTop + x.offsetHeight > top + 1);
        f();
        if (end || !first) toEnd(); else field.scrollTop = first.offsetTop;
        text.layoutChanged();
      },
      // An element that is moved in the document loses its scroll position.
      restore() { if (atEnd) toEnd(); else field.scrollTop = scrolledTo; },
    };
  };
}
