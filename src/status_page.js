// status.html: the status output in a window of its own, driven over node-ipc.
const qp = require('querystring').parse(window.location.search.slice(1));
// eslint-disable-next-line import/no-unresolved
const nodeIpc = require('node-ipc').default;

let rm;
const view = window.createStatusOutput(document.getElementById('diagnostic_log'), {
  close: () => { if (rm) rm.emit('statClose'); },
  clear: () => { if (rm) rm.emit('statClear'); },
});
window.diagnosticText = view.text;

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
    window.fontSize.follow(rm, view.change);
  });
  rm.on('disconnect', () => {
    nodeIpc.log('disconnected from ride_master'.notice);
    window.onbeforeunload = null;
    window.close();
  });
  rm.on('add', view.add);
  rm.on('clear', view.clear);
  rm.on('setTheme', window.setPageTheme);
  rm.on('caption', (caption) => {
    document.title = `Status Output - ${caption}`;
  });
});
