// Run against a local Wrangler instance. Every run starts a fresh room.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { EventEmitter, once } from 'node:events';

const port = Number(process.argv[2] ?? 8787);
assert.ok(Number.isInteger(port) && port > 0 && port < 65536, 'Expected a local port number');
const origin = 'http://127.0.0.1:' + port;
const url = 'ws://127.0.0.1:' + port + '/api/rooms/' + randomUUID();
const changes = new EventEmitter();
const clients = [];

function connect(token, options = {}) {
  const socket = new WebSocket(url, { headers: { Origin: origin } });
  const send = (message) => socket.send(JSON.stringify(message));
  const client = {
    socket,
    command: (command) => send({ type: 'command', command }),
    transfer: (action) => send({ type: 'inventory', revision: client.revision, action }),
    defeats: [],
  };
  clients.push(client);
  socket.onopen = () => send({ type: 'join', version: 1, token, ...options });
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.type === 'ping') return send({ type: 'pong' });
    if (message.type === 'error') client.error = message.reason;
    if (message.type === 'welcome') client.welcome = message;
    if (message.type === 'welcome' || message.type === 'inventory') {
      client.loot = JSON.parse(message.inventory);
      client.revision = message.revision;
      if (message.result) client.result = message.result;
    }
    if (message.type === 'frame') {
      const { frame } = message;
      client.frame = frame;
      client.defeats.push(...frame.dragons.filter((event) => event.type === 'defeat'));
      if (frame.drops.length) client.error = 'client was asked to create loot';
      const heals = [...frame.events, ...frame.other].find((event) => event.type === 'heal');
      if (heals) client.heal = heals.amount;
    }
    changes.emit('update');
  };
  socket.onerror = () => {
    client.error = 'connection failed, check the local Wrangler server';
    changes.emit('update');
  };
  socket.onclose = () => {
    client.closed = true;
    changes.emit('update');
  };
  return client;
}

async function waitFor(step, ready) {
  const signal = AbortSignal.timeout(15000);
  while (!ready()) {
    const failed = clients.find((c) => !c.finished && (c.error || c.closed));
    if (failed) throw Error(step + ' failed, ' + (failed.error ?? 'unexpected disconnection'));
    try {
      await once(changes, 'update', { signal });
    } catch (error) {
      if (signal.aborted) throw Error('Timed out waiting for ' + step);
      throw error;
    }
  }
}

try {
  const hostToken = randomUUID();
  const invite = randomUUID();
  const host = connect(hostToken, { create: true, invite });
  await waitFor('host welcome', () => host.welcome);
  assert.equal(host.welcome.seat, 0);
  assert.ok(host.welcome.invite === invite, 'Host needs a valid invitation');

  const guest = connect(randomUUID(), { invite });
  await waitFor('two players', () => host.frame?.peer && guest.frame?.peer);
  assert.equal(guest.welcome.seat, 1);
  assert.ok(!guest.welcome.invite, 'Guest must not receive the invitation');
  assert.equal(host.frame.me.id, guest.frame.peer.id);
  assert.equal(guest.frame.me.id, host.frame.peer.id);

  const extra = connect(randomUUID(), { invite });
  await waitFor('third player rejection', () => extra.error);
  assert.equal(extra.error, 'full');
  extra.finished = true;

  guest.command({ type: 'follow' });
  await waitFor('follow', () => guest.frame.following);
  host.command({ type: 'stairs' });
  await waitFor('both players descending', () => host.frame.me.below && guest.frame.me.below);
  host.command({ type: 'auto', target: 0 });
  await waitFor('dragon damage', () => host.frame.me.hero.hp < host.frame.me.hero.maxHp);
  await waitFor(
    'shared dragon target',
    () =>
      host.frame.battle.aggro?.[0] === host.frame.me.id &&
      guest.frame.battle.aggro?.[0] === host.frame.me.id,
  );
  guest.command({ type: 'cast', slot: 1 });
  await waitFor('shared healing event', () => host.heal > 0 && guest.heal > 0);
  assert.equal(host.heal, guest.heal);
  guest.command({ type: 'cast', slot: 2 });
  await waitFor(
    'shared ward',
    () => host.frame.me.hero.shield === 'ward' && guest.frame.peer?.hero.shield === 'ward',
  );
  guest.command({ type: 'auto', target: 0 });
  await waitFor(
    'dragon defeat and shared corpse',
    () =>
      host.defeats.length && guest.defeats.length && host.loot.bodies[0] && guest.loot.bodies[0],
  );
  assert.equal(host.defeats.length, 1);
  assert.deepEqual(host.defeats, guest.defeats);
  assert.equal(host.defeats[0].source, 0);
  assert.deepEqual(host.frame.battle.aggro, [null, null]);
  assert.deepEqual(guest.frame.battle.aggro, [null, null]);
  assert.equal(Object.keys(host.loot.bodies).length, 1);
  assert.deepEqual(host.loot.bodies, guest.loot.bodies);

  const gold = (items) => items.find((item) => item?.id === 'gold')?.count ?? 0;
  const coins = gold(host.loot.bodies[0].items);
  assert.ok(coins > 0);
  host.transfer({ type: 'take', body: 0, to: { side: 'pack', id: 0 } });
  await waitFor('pickup acknowledgement', () => host.result);
  assert.equal(host.result, 'ok');
  await waitFor('loot synchronization', () => guest.revision === host.revision);
  assert.equal(gold(host.loot.packs[0]), coins);
  assert.equal(gold(guest.loot.packs[0]), 0);
  assert.equal(gold(guest.loot.bodies[0].items), 0);

  host.finished = true;
  host.socket.close();
  await waitFor('host disconnect', () => host.closed);
  const resumed = connect(hostToken);
  await waitFor('reconnection', () => resumed.welcome && resumed.frame?.peer);
  assert.equal(resumed.welcome.seat, 0);
  assert.deepEqual(resumed.loot, host.loot);
  console.log(
    'PASS: invitation, two-player combat, aggro, shared loot, private bags and reconnect.',
  );
} finally {
  for (const client of clients) client.socket.close();
}
