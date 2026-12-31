import type { Skills } from './trades';
import { DuoWorld, type Command } from './duo';

type Request =
  | Command
  | { type: 'meals'; meals: Skills['meal'][] }
  | { type: 'join'; respawns: number[] }
  | { type: 'leave' | 'pong' };
const connections = new Map<number, { port: MessagePort; last: number }>();
let room: DuoWorld | undefined;
let lastTick = 0;
let timer: ReturnType<typeof setInterval> | undefined;
let ping = 0;

function remove(id: number) {
  const connection = connections.get(id);
  if (!connection) return;
  connection.port.close();
  connections.delete(id);
  room?.leave(id);
  if (!connections.size) {
    clearInterval(timer);
    timer = undefined;
    room = undefined;
  }
}

function tick() {
  if (!room) return;
  const now = performance.now();
  // Keep a single simulation clock while the user switches tabs.
  const elapsed = Math.min(250, now - lastTick);
  lastTick = now;
  const check = now > ping;
  if (check) ping = now + 2000;
  for (const [id, c] of connections) {
    if (now - c.last > 30000) {
      c.port.postMessage('expired');
      remove(id);
    } else if (check) c.port.postMessage('ping');
  }
  if (!connections.size) return;
  for (const [id, frame] of room.tick(elapsed)) connections.get(id)?.port.postMessage(frame);
}

function connect(e: MessageEvent) {
  const port = e.ports[0];
  let id: number | null = null;
  port.onmessage = ({ data }: MessageEvent<Request>) => {
    if (data.type === 'join') {
      if (id !== null) return;
      if (!room) room = new DuoWorld(data.respawns);
      id = room.join();
      if (id === null) {
        port.postMessage('full');
        port.close();
        return;
      }
      const now = performance.now();
      connections.set(id, { port, last: now });
      if (!timer) {
        lastTick = now;
        timer = setInterval(tick, 1000 / 40);
      }
      return;
    }
    if (id === null || !connections.has(id)) return;
    connections.get(id)!.last = performance.now();
    if (data.type === 'leave') remove(id);
    else if (data.type === 'meals') room?.setMeals(id, data.meals);
    else if (data.type !== 'pong') room?.command(id, data as Command);
  };
}
(self as unknown as { onconnect: (e: MessageEvent) => void }).onconnect = connect;
