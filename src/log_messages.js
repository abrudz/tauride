// The names of the messages between Ride and the interpreter, for the filter of the protocol log
// (src/log_page.js). docs/protocol.md describes the messages.
(function logMessagesModule(root) {
  const HANDSHAKE = ['SupportedProtocols', 'UsingProtocol'];
  const MESSAGES = {
    send: [
      'ClearTraceStopMonitor', 'CloseAllWindows', 'CloseWindow', 'Connect', 'Continue',
      'ContinueTrace', 'Cutback', 'Disconnect', 'Edit', 'Execute', 'Exit', 'ExitMultilineInput',
      'FormatCode', 'GetAutocomplete', 'GetConfiguration', 'GetHelpInformation', 'GetLanguageBar',
      'GetLog', 'GetSIStack', 'GetSyntaxInformation', 'GetThreads', 'GetValueTip',
      'GetWindowLayout', 'Identify', 'PauseAllThreads', 'ReplyOptionsDialog', 'ReplyStringDialog',
      'ReplyTaskDialog', 'RestartThreads', 'RunCurrentLine', 'SaveChanges', 'SetConfiguration',
      'SetLineAttributes', 'SetPW', 'SetSIStack', 'SetThread', 'ShowAsArrayNotation', 'StepInto',
      'StrongInterrupt', 'Subscribe', 'TraceBackward', 'TraceForward', 'TracePrimitive',
      'TreeList', 'WeakInterrupt', ...HANDSHAKE,
    ],
    recv: [
      'AppendSessionOutput', 'CloseWindow', 'Disconnect', 'EchoInput', 'GotoWindow', 'HadError',
      'Identify', 'InternalError', 'InterpreterHeartBeat', 'InterpreterStatus', 'InvalidSyntax',
      'NotificationMessage', 'OpenWindow', 'OptionsDialog', 'ReplyClearTraceStopMonitor',
      'ReplyFormatCode', 'ReplyGetAutocomplete', 'ReplyGetConfiguration',
      'ReplyGetHelpInformation', 'ReplyGetLanguageBar', 'ReplyGetLog', 'ReplyGetSIStack',
      'ReplyGetSyntaxInformation', 'ReplyGetThreads', 'ReplyIdentify', 'ReplySaveChanges',
      'ReplySetThread', 'ReplyTreeList', 'SetHighlightLine', 'SetPromptType',
      'SetSessionLineGroup', 'ShowHTML', 'StatusOutput', 'StringDialog', 'SysError',
      'TaskDialog', 'UpdateDisplayName', 'UpdateSessionCaption', 'UpdateWindow', 'ValueTip',
      'WindowTypeChanged', ...HANDSHAKE,
    ],
  };
  // Alphabetical, with the reply to a message that the other side does not know last.
  const LAST = 'UnknownCommand';
  const sorted = (names) => [...[...new Set(names)].filter((x) => x !== LAST).sort(), LAST];

  // An entry of the log starts with a time in milliseconds. A message follows, with its direction
  // and mostly as JSON, or a remark, such as that the interpreter has disconnected.
  const parse = (entry) => {
    const [, kind, json, plain] = /^\d+ (send|recv) (?:\["(\w+)"|(\w+)=)/.exec(entry) || [];
    return { kind, name: json || plain };
  };

  const api = {
    messages: { send: sorted(MESSAGES.send), recv: sorted(MESSAGES.recv) }, sorted, parse,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.logMessages = api;
}(typeof window !== 'undefined' ? window : {}));
