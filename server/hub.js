// Registry of connected players and small helpers for messaging them.
// The role stored here is always loaded from PostgreSQL; clients can never set it.
export const online = new Map(); // playerId -> session record

export const hooks = {
  // Set by the room manager: called whenever a player's public appearance/role/level changes.
  playerChanged: (_id) => {},
};

let ioRef = null;
export function setIo(io) {
  ioRef = io;
}
export function io() {
  return ioRef;
}

export function toPlayer(id, event, data) {
  const o = online.get(id);
  if (o && o.socket && o.socket.connected) o.socket.emit(event, data);
}

export function notify(id, text, kind = 'info') {
  toPlayer(id, 'notify', { text, kind });
}

export function broadcastAll(event, data) {
  if (ioRef) ioRef.emit(event, data);
}
