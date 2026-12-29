// status.html: the status output window, driven over node-ipc.
const qp = require('querystring').parse(window.location.search.slice(1));
// eslint-disable-next-line import/no-unresolved
const nodeIpc = require('node-ipc').default;

// Gives an element with a child for each message, which has a colour by its type, what
// src/diagnostic.js uses of a text area. The page has one selection, which an input takes when it
// gets the focus, so the element remembers its own.
function textLines(element) {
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
}

let rm;
const status = textLines(document.getElementById('status'));
status.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
    event.preventDefault();
    status.select();
  }
});
window.diagnosticText = window.createDiagnosticText(
  document.getElementById('diagnostic_log'),
  () => { if (rm) rm.emit('statClose'); },
  status,
);

// Changes the layout, and stays at the end or at the same message.
const change = (f) => {
  const end = status.scrollHeight - status.clientHeight - status.scrollTop < 3;
  const first = [...status.children].find((x) => x.offsetTop + x.offsetHeight > status.scrollTop);
  f();
  status.scrollTop = end || !first ? status.scrollHeight : first.offsetTop;
  window.diagnosticText.layoutChanged();
};

nodeIpc.config.id = 'statusWin';
nodeIpc.config.appspace = qp.appid;
nodeIpc.config.retry = 1500;
nodeIpc.config.silent = true;
nodeIpc.connectTo('ride_master', () => {
  rm = nodeIpc.of.ride_master;
  rm.on('connect', () => {
    window.onbeforeunload = (e) => {
      e.returnValue = false;
      rm.emit('statClose');
    };
    rm.emit('statCreated');
    window.fontSize.follow(rm, change);
  });
  rm.on('disconnect', () => {
    nodeIpc.log('disconnected from ride_master'.notice);
    window.onbeforeunload = null;
    window.close();
  });
  rm.on('add', window.diagnosticText.append);
  rm.on('setTheme', window.setPageTheme);
  rm.on('caption', (caption) => {
    document.title = `Status Output - ${caption}`;
  });
});
