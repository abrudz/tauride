// log.html: the protocol log in a window of its own. The session window, which has the messages,
// calls window.protocolLog, and hears over node-ipc of what is to be remembered.
const qp = require('querystring').parse(window.location.search.slice(1));
// eslint-disable-next-line import/no-unresolved
const nodeIpc = require('node-ipc').default;

let session;
const tell = (name, data) => { session && session.emit(name, data); };
window.protocolLog = window.createProtocolLog(document.getElementById('diagnostic_log'), {
  remember: (name, value) => tell('prf', [name, value]),
  clear: () => tell('logClear'),
});
window.diagnosticText = window.protocolLog.text;

nodeIpc.config.id = 'logWin';
nodeIpc.config.appspace = qp.appid;
nodeIpc.config.retry = 1500;
nodeIpc.config.silent = true;
nodeIpc.connectTo('ride_master', () => {
  session = nodeIpc.of.ride_master;
  session.on('connect', () => window.fontSize.follow(session, window.protocolLog.change));
});
