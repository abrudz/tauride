{
  const encodeHTML = (i) => $('<div/>').text(i).html();

  // The threads pane.
  D.Threads = function Threads() {
    const u = this;
    u.dom = I.threads_pane;
    u.dom.hidden = 0;
    u.list = new D.ListView('threads', {
      item_class: 'threaditem',
      click_handler(e) { D.send('SetThread', { tid: e.tid }); },
      sortFn(p, n) { return p.tid - n.tid; },
      renderItem(item) {
        return `<td class=thread_desc>${encodeHTML(item.description)}</td>`
             + `<td class=thread_state>${encodeHTML(item.state)}</td>`
             + `<td class=thread_tid>${encodeHTML(item.tid)}</td>`
             + `<td class=thread_flags>${encodeHTML(item.flags)}</td>`;
      },
      no_item_message: '&lt;no threads&gt;',
    });
    u.tb = $(u.dom).find('a');
    u.tb.mousedown((x) => {
      if (x.currentTarget.matches('.tb_btn')) {
        x.currentTarget.className += ' armed';
        x.preventDefault();
      }
    });
    u.tb.on('mouseout mouseup', (x) => {
      if (x.currentTarget.matches('.tb_btn')) {
        x.currentTarget.classList.remove('armed');
        x.preventDefault();
      }
    });
    u.tb.click((x) => {
      const t = x.currentTarget;
      if (t.matches('.tb_btn')) {
        const c = t.className.replace(/^.*\btb_([A-Z]{2,3})\b.*$/, '$1');
        u[c] && u[c]();
        return !1;
      }
      return !0;
    });
  };
  D.Threads.prototype = {
    TFR() { D.ide.refreshStats(); },
    RM() { D.send('Continue', { win: this.list.selected.tid }); },
    MA() { D.send('RestartThreads', {}); },
  };

  // The SI stack pane.
  D.SIStack = function SIStack() {
    const u = this;
    u.dom = I.sistack_pane;
    u.dom.hidden = 0;
    u.list = new D.ListView('sistack', {
      item_class: 'stackitem',
      click_handler(e) { D.send('SetSIStack', { stack: e.description }); },
      no_item_message: '&lt;no stack&gt;',
      renderItem(item) {
        return `<td class=stack_desc> ${encodeHTML(item.description)}</td>`;
      },
    });
  };
}
