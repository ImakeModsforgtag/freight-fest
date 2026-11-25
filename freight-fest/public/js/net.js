// Socket.IO connection to the SAME origin that served the page, so the deployed Render URL
// is used automatically (https -> wss). Nothing here is hardcoded to localhost.
/* global io */
export class Net {
  constructor() {
    this.socket = io({
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 800,
      reconnectionDelayMax: 5000,
      timeout: 15000,
    });
  }

  on(event, fn) {
    this.socket.on(event, fn);
  }

  get connected() {
    return this.socket.connected;
  }

  rpc(method, args = {}) {
    return new Promise((resolve) => {
      if (!this.socket.connected) return resolve({ ok: false, error: 'Not connected to the server.' });
      this.socket.timeout(10000).emit('rpc', method, args, (err, res) => {
        if (err) resolve({ ok: false, error: 'The server did not respond. Please try again.' });
        else resolve(res || { ok: false, error: 'Empty response' });
      });
    });
  }

  pose(data) {
    if (this.socket.connected) this.socket.volatile.emit('pose', data);
  }

  voice(msg) {
    if (this.socket.connected) this.socket.emit('voice', msg);
  }
}
