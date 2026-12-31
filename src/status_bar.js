// Scrolls the fields of the status bar when they do not fit, as src/ribbon.js scrolls the ribbon.
// They keep the cursor position, at their right end, in view until the user scrolls away from it.
{
  const { ends, scrolled } = D.ribbonCore;
  const SCROLL_MS = 150;
  const fields = I.sb_right;
  let atEnd = true; // whether the right end is to stay in view
  let measured; // the widths that the position was last adapted to
  let goal = null; // how far the fields will be scrolled once they stop, or null if they are still

  const room = () => fields.getBoundingClientRect().width;
  const widths = () => [...fields.children].map((e) => e.getBoundingClientRect().width);
  const showEnds = () => {
    const { left, right } = ends(widths(), room(), fields.scrollLeft);
    I.sb_scroll_left.hidden = !left;
    I.sb_scroll_right.hidden = !right;
    return { left, right };
  };
  const stop = () => { $(fields).stop(true); goal = null; };

  const measure = () => [room(), ...widths()].join();
  // A frame has its scroll events before its resize events, so a field that has just become wider
  // can put the end out of view here without the user having scrolled.
  fields.onscroll = () => {
    const { right } = showEnds();
    if (measure() === measured) atEnd = !right;
  };
  const resized = new ResizeObserver(() => {
    measured = measure();
    if (atEnd) fields.scrollLeft = fields.scrollWidth;
    showEnds();
  });
  [fields, ...fields.children].forEach((e) => resized.observe(e));

  I.sb_view.onwheel = (e) => {
    e.preventDefault();
    stop();
    fields.scrollLeft += e.deltaX || e.deltaY;
    atEnd = !showEnds().right;
  };
  [[I.sb_scroll_left, -1], [I.sb_scroll_right, 1]].forEach(([button, step]) => {
    button.onclick = () => {
      // A click before the fields have stopped goes on from where they are going.
      const at = goal === null ? fields.scrollLeft : goal;
      const to = scrolled(widths(), room(), button.offsetWidth, at, step);
      stop();
      goal = to;
      $(fields).animate({ scrollLeft: to }, SCROLL_MS, () => { goal = null; });
    };
  });
}
