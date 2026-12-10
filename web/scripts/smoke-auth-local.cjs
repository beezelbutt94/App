// Preloaded only in the isolated browser smoke build and server. A request
// accidentally sent by an SSR component must never reach a hosted service.
const { Socket } = require("node:net");
const connect = Socket.prototype.connect;
Socket.prototype.connect = function (...args) {
  const [options, second] = Array.isArray(args[0]) ? args[0] : args;
  const host = options && typeof options === "object" ? options.host : second;
  if (typeof host === "string" && !["127.0.0.1", "::1", "localhost"].includes(host)) {
    throw new Error("External connection blocked in browser test");
  }
  return connect.apply(this, args);
};
