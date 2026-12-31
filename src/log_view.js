// The protocol log: the messages between Ride and the interpreter, in a window of its own
// (log.html) or in a pane.

// Makes an empty element the log. remember(name, value) stores a preference, and clear() empties
// the list of messages that the log starts with when it is opened again.
window.createProtocolLog = (root, { remember, clear, inPane }) => {
  const { messages, sorted, parse } = window.logMessages;
  const field = document.createElement('textarea');
  field.readOnly = true;
  field.wrap = 'off';
  field.setAttribute('aria-label', 'Protocol log');
  window.createDiagnosticView(root, field, `
    <button id=log_filter_button title=Filter aria-label=Filter aria-expanded=false aria-controls=log_filter><span class="fas fa-filter"></span></button>
    <button id=log_clear>Clear</button>
    <label><input type=checkbox id=log_auto_scroll checked>Auto-scroll</label>
    <label><input type=checkbox id=log_wrap>Wrap</label>`);
  const byId = (id) => root.querySelector(`#${id}`);
  const autoScroll = byId('log_auto_scroll');
  const wrap = byId('log_wrap');
  const filterButton = byId('log_filter_button');
  const filter = document.createElement('div');
  filter.id = 'log_filter';
  filter.hidden = true;
  const text = window.createDiagnosticText(root, undefined, field, inPane);

  const entries = []; // { text, kind, name }
  const off = new Set(); // the messages that the filter leaves out, such as 'send Execute'
  let shown = []; // the entries in the field: { index in entries, at: offset in the field's text }
  let length = 0; // of the field's text

  // A text area does not tell where a part of its text is, so a copy with the same layout does.
  const copy = document.createElement('div');
  copy.className = 'log_copy';
  copy.setAttribute('aria-hidden', 'true');
  field.after(copy, filter);
  const position = (start, end) => {
    if (copy.textContent !== field.value) copy.textContent = field.value;
    copy.style.width = `${field.clientWidth}px`;
    const range = document.createRange();
    range.setStart(copy.firstChild, start);
    range.setEnd(copy.firstChild, end);
    const box = copy.getBoundingClientRect();
    // For a range at the start of a line, WebKit can add an empty rectangle at the end of the line
    // before it.
    const rects = [...range.getClientRects()];
    const parts = rects.filter((x) => x.width > 0);
    if (!parts.length) parts.push(rects.at(-1) || box);
    const top = Math.min(...parts.map((x) => x.top));
    const left = Math.min(...parts.map((x) => x.left));
    return {
      top: top - box.top,
      left: left - box.left,
      width: Math.max(...parts.map((x) => x.right)) - left,
      height: Math.max(...parts.map((x) => x.bottom)) - top,
    };
  };

  let scrolledTo = 0;
  const toEnd = () => {
    field.scrollTop = field.scrollHeight;
    scrolledTo = field.scrollTop;
  };
  const firstInView = () => {
    let low = 0;
    let high = shown.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      const { top, height } = position(shown[middle].at, shown[middle].at + 1);
      if (top + height / 2 < field.scrollTop) low = middle + 1; else high = middle;
    }
    return low < shown.length ? shown[low].index : entries.length;
  };
  // Changes what the field shows, or its layout, and stays at the same entry or at the end.
  const change = (f) => {
    const first = autoScroll.checked ? entries.length : firstInView();
    f();
    const next = shown.find(({ index }) => index >= first);
    if (next) field.scrollTop = position(next.at, next.at + 1).top; else toEnd();
    text.layoutChanged();
  };

  // Adds an entry to the list of those shown, and returns its text.
  const show = (index) => {
    const line = `${entries[index].text}\n`;
    shown.push({ index, at: length });
    length += line.length;
    return line;
  };
  const passes = ({ kind, name }) => !off.has(`${kind} ${name}`);
  const render = () => {
    change(() => {
      shown = [];
      length = 0;
      text.replace(entries.map((entry, i) => (passes(entry) ? show(i) : '')).join(''));
    });
  };

  // By direction: { all: check mark, items: Map from name to { box, label }, element }.
  const groups = {};
  const checkBox = (caption, onchange) => {
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.onchange = onchange;
    label.append(box, caption);
    return { box, label };
  };
  const syncFilter = () => {
    Object.entries(groups).forEach(([kind, { all, items }]) => {
      let on = 0;
      items.forEach(({ box }, name) => {
        box.checked = passes({ kind, name });
        on += box.checked;
      });
      all.checked = on === items.size;
      all.indeterminate = on > 0 && on < items.size;
    });
    filterButton.classList.toggle('active', off.size > 0);
  };
  const setFilter = (kind, names, on) => {
    names.forEach((name) => { off[on ? 'delete' : 'add'](`${kind} ${name}`); });
    syncFilter();
    render();
    remember('logFilter', [...off]);
  };
  // An interpreter can send messages that src/log_messages.js does not have.
  const addToFilter = (kind, name) => {
    const { items, element } = groups[kind];
    if (items.has(name)) return;
    const item = checkBox(name, () => setFilter(kind, [name], item.box.checked));
    items.set(name, item);
    const names = sorted([...items.keys()]);
    const next = items.get(names[names.indexOf(name) + 1]);
    if (next) next.label.before(item.label); else element.append(item.label);
  };
  Object.entries(messages).forEach(([kind, names]) => {
    const element = document.createElement('div');
    element.setAttribute('role', 'group');
    element.setAttribute('aria-label', kind);
    const items = new Map();
    const all = checkBox(kind, () => setFilter(kind, [...items.keys()], all.box.checked));
    all.label.className = 'log_filter_all';
    element.append(all.label);
    filter.append(element);
    groups[kind] = { all: all.box, items, element };
    names.forEach((name) => addToFilter(kind, name));
  });

  const openFilter = (open) => {
    filter.hidden = !open;
    filterButton.setAttribute('aria-expanded', open);
  };
  filterButton.onclick = () => openFilter(filter.hidden);
  document.addEventListener('pointerdown', ({ target }) => {
    if (!filter.contains(target) && !filterButton.contains(target)) openFilter(false);
  });
  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || filter.hidden) return;
    event.preventDefault();
    event.stopPropagation();
    openFilter(false);
    filterButton.focus();
  }, true);

  const empty = () => {
    entries.length = 0;
    render();
  };
  byId('log_clear').onclick = () => {
    empty();
    clear();
  };

  // The check mark says whether the next message scrolls the log. Reading or copying what is there
  // needs it to stand still, so scrolling up, selecting text and searching remove the check mark.
  const hold = () => { autoScroll.checked = false; };
  // A pane that is moved in the document is at the top until restore() is called, which is before
  // the animation frame.
  field.addEventListener('scroll', () => requestAnimationFrame(() => {
    const { scrollTop, scrollHeight, clientHeight } = field;
    if (scrollTop < scrolledTo && scrollHeight - clientHeight - scrollTop >= 3) hold();
    scrolledTo = scrollTop;
  }));
  const holdSelection = () => { if (field.selectionStart !== field.selectionEnd) hold(); };
  field.addEventListener('select', holdSelection);
  document.addEventListener('selectionchange', holdSelection);
  root.querySelector('input[type=search]').addEventListener('input', hold);
  root.querySelectorAll('[data-diagnostic=previous], [data-diagnostic=next]')
    .forEach((button) => button.addEventListener('click', hold));
  autoScroll.onchange = () => {
    if (autoScroll.checked) {
      field.setSelectionRange(length, length);
      toEnd();
    }
    remember('logAutoScroll', +autoScroll.checked);
  };
  new ResizeObserver(() => { if (autoScroll.checked) toEnd(); }).observe(field);

  const setWrap = () => change(() => {
    field.wrap = wrap.checked ? 'soft' : 'off';
    root.classList.toggle('log_wrapped', wrap.checked);
    // src/diagnostic.js finds a match by its line and column, which wrapping changes.
    field.partPosition = wrap.checked ? position : undefined;
  });
  wrap.onchange = () => {
    setWrap();
    remember('logWrap', +wrap.checked);
  };

  const add = (lines) => {
    let chunk = '';
    lines.forEach((line) => {
      const entry = { text: line.replace(/\r\n?/g, '\n'), ...parse(line) };
      if (entry.name) addToFilter(entry.kind, entry.name);
      entries.push(entry);
      if (passes(entry)) chunk += show(entries.length - 1);
    });
    syncFilter();
    if (!chunk) return;
    const { scrollTop } = field;
    text.append(chunk);
    if (autoScroll.checked) toEnd(); else field.scrollTop = scrollTop;
  };
  return {
    text,
    add,
    change,
    // An element that is moved in the document loses its scroll position.
    restore() { if (autoScroll.checked) toEnd(); else field.scrollTop = scrolledTo; },
    // Shows the messages so far, with what was remembered.
    start(options) {
      openFilter(false);
      off.clear();
      empty();
      options.filter.forEach((x) => {
        const [kind, name] = x.split(' ');
        if (!groups[kind] || !name) return;
        off.add(x);
        addToFilter(kind, name);
      });
      autoScroll.checked = !!options.autoScroll;
      wrap.checked = !!options.wrap;
      setWrap();
      add(options.entries);
    },
  };
};
