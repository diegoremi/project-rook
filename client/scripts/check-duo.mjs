// Run against a local Wrangler instance. Every run starts a fresh room.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { EventEmitter, once } from 'node:events';
import { readFileSync } from 'node:fs';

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
    send,
    command: (command) => send({ type: 'command', command }),
    transfer: (action) => send({ type: 'inventory', revision: client.revision, action }),
    trade: (action) => send({ type: 'trade', revision: client.revision, action }),
    defeats: [],
    chat: [],
    npcs: [],
    echoes: [],
    system: [],
  };
  clients.push(client);
  socket.onopen = () => send({ type: 'join', version: 1, token, ...options });
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.type === 'ping') return send({ type: 'pong' });
    if (message.type === 'error') client.error = message.reason;
    if (message.type === 'welcome') {
      client.welcome = message;
      if (message.trades) send({ type: 'trade-ready' });
      if (message.npcs) send({ type: 'npc-ready' });
    }
    if (message.type === 'trade') client.tradeState = message;
    if (message.type === 'chat') client.chat.push(message);
    if (message.type === 'echo') client.echoes.push(message);
    if (message.type === 'npc') client.npcs.push(message);
    if (message.type === 'system') client.system.push(message);
    if (message.type === 'voice-link') client.link = message.link;
    if (message.type === 'voice-signal') client.error = 'unrequested voice negotiation';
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

  assert.equal(host.frame.ack, 0);
  assert.ok(host.welcome.probe && guest.welcome.probe);
  host.send({ type: 'probe', id: 8 });
  host.send({ type: 'command', seq: 1, command: { type: 'stop' } });
  await waitFor(
    'private echo and idle acknowledgement',
    () => host.frame.ack === 1 && host.echoes.length,
  );
  assert.deepEqual(host.echoes, [{ type: 'echo', id: 8 }]);
  assert.equal(guest.frame.ack, 0);
  host.send({ type: 'command', seq: 2, command: { type: 'steer', x: 0, y: 0 } });
  guest.send({ type: 'command', seq: 1, command: { type: 'stop' } });
  await waitFor(
    'independent acknowledgements',
    () => host.frame.ack === 2 && guest.frame.ack === 1,
  );
  assert.deepEqual(guest.echoes, []);

  const extra = connect(randomUUID(), { invite });
  await waitFor('third player rejection', () => extra.error);
  assert.equal(extra.error, 'full');
  extra.finished = true;

  // Only the server knows who sent the message and who could hear it.
  host.send({
    type: 'chat',
    text: '  Hola\n  equipo  ',
    range: 'whisper',
    from: guest.frame.me.id,
  });
  await waitFor('local chat', () => host.chat.length && guest.chat.length);
  assert.deepEqual(host.chat, guest.chat);
  assert.deepEqual(guest.chat[0], {
    type: 'chat',
    from: host.frame.me.id,
    selected: host.frame.me.selected,
    text: 'Hola equipo',
    range: 'whisper',
    delivered: 1,
  });
  const available = host.welcome.voiceAvailable;
  assert.equal(typeof available, 'boolean');
  assert.equal(available, guest.welcome.voiceAvailable);
  host.send({ type: 'voice', enabled: true });
  if (available) {
    guest.send({ type: 'voice', enabled: true });
    await waitFor('nearby voice link', () => host.link && host.link === guest.link);
    host.send({ type: 'voice', enabled: false });
    await waitFor('voice opt-out', () => host.link === null && guest.link === null);
    guest.send({ type: 'voice', enabled: false });
  } else {
    await waitFor('voice unavailable', () => host.system.length);
    assert.equal(host.link, undefined);
    assert.equal(guest.link, undefined);
  }

  // The guest cannot impersonate a nearby player or overhear their dialogue.
  assert.ok(host.welcome.npcs && guest.welcome.npcs);
  const map = JSON.parse(
    readFileSync(new URL('../src/explore/world/havenreach.tmj', import.meta.url), 'utf8'),
  );
  const bran = map.layers
    .flatMap((layer) => layer.objects ?? [])
    .find((obj) => obj.name === 'bran');
  const tile = {
    x: Math.floor(bran.x / map.tilewidth) + 1,
    y: Math.floor(bran.y / map.tileheight),
  };
  const spawn = host.frame.me.tile;
  const reached = (player, { x, y }) =>
    player.frame.me.tile.x === x && player.frame.me.tile.y === y;
  host.command({ type: 'go', tile });
  await waitFor(
    'Bran approach',
    () =>
      reached(host, tile) &&
      host.npcs.some((event) => event.id === 'bran' && event.line === 'ambient1'),
  );
  const talk = { type: 'npc', id: 'bran', action: 'talk' };
  guest.send({ ...talk, tile, seat: 0 });
  guest.send(talk);
  host.send(talk);
  await waitFor('private greeting', () =>
    host.npcs.some((event) => event.id === 'bran' && event.line === 'hello1'),
  );
  host.send({ ...talk, action: 'bye' });
  await waitFor('private goodbye', () => host.npcs.at(-1)?.line === 'bye');
  assert.deepEqual(guest.npcs, []);

  // Two simultaneous visitors get different greetings at the same speaker.
  guest.command({ type: 'go', tile });
  await waitFor('second visitor', () => reached(guest, tile));
  host.send(talk);
  guest.send(talk);
  await waitFor(
    'independent conversations',
    () =>
      host.npcs.some((event) => event.line === 'return') &&
      guest.npcs.some((event) => event.line === 'hello1'),
  );
  for (const player of [host, guest]) player.command({ type: 'go', tile: spawn });
  await waitFor('return from Bran', () => reached(host, spawn) && reached(guest, spawn));
  assert.deepEqual(
    host.npcs.map((event) => event.line),
    ['ambient1', 'hello1', 'bye', 'return'],
  );
  assert.deepEqual(
    guest.npcs.map((event) => event.line),
    ['ambient1', 'hello1'],
  );

  assert.ok(host.welcome.trades && guest.welcome.trades);
  const vein = { x: 19, y: 11 };
  const miners = [host, guest];
  for (const player of miners) player.command({ type: 'go', tile: vein });
  await waitFor('village vein', () => miners.every((player) => reached(player, vein)));
  const extract = { type: 'start', site: 'village' };
  host.trade(extract);
  await waitFor('shared reservation', () => guest.tradeState?.view.busy.includes('village'));
  assert.equal(guest.tradeState.view.job, undefined);
  assert.equal(guest.tradeState.notice, undefined);
  guest.trade(extract);
  await waitFor('contested vein', () => guest.tradeState.notice?.includes('ocupada'));
  await waitFor(
    'first copper',
    () => host.loot.skills[0].xp.mining === 1 && !host.tradeState.view.job,
  );
  host.trade(extract);
  await waitFor('shared depletion', () => miners.every((p) => p.loot.veins.village?.charges === 0));
  assert.equal(host.loot.packs[0].find((i) => i?.id === 'copper').count, 2);
  assert.equal(guest.loot.skills[1].xp.mining, 0);
  assert.ok(!guest.loot.packs[1].some((i) => i?.id === 'copper'));
  for (const player of miners) player.command({ type: 'go', tile: spawn });
  await waitFor('return from mining', () => miners.every((p) => reached(p, spawn)));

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

  host.transfer({ type: 'harvest', hero: 0, tool: 'skin', body: 0 });
  await waitFor('skin dragon', () => host.loot.bodies[0]?.skin === 0);
  host.transfer({ type: 'take', body: 0, to: { side: 'pack', id: 0 } });
  await waitFor('pick up hide', () => host.loot.packs[0].some((i) => i?.id === 'hide'));
  host.command({ type: 'stairs' });
  await waitFor('leave the cave', () => !host.frame.me.below);
  const bench = { x: 17, y: 16 };
  host.command({ type: 'go', tile: bench });
  await waitFor('workbench', () => reached(host, bench));
  host.trade({ type: 'craft', recipe: 'satchel' });
  await waitFor('craft explorer bag', () => host.loot.skills[0].xp.leather === 1);
  assert.equal(host.loot.packs[0].find((i) => i?.id === 'satchel').inside.length, 12);
  assert.ok(!host.loot.packs[0].some((i) => i?.id === 'copper'));
  await waitFor('inventory revision', () => guest.revision === host.revision);
  assert.equal(guest.loot.skills[0].xp.leather, 0);

  host.finished = true;
  host.socket.close();
  await waitFor('host disconnect', () => host.closed);
  const resumed = connect(hostToken);
  await waitFor('reconnection', () => resumed.welcome && resumed.frame?.peer);
  assert.equal(resumed.welcome.seat, 0);
  assert.deepEqual(resumed.loot, host.loot);
  assert.deepEqual(resumed.chat, []);
  assert.deepEqual(resumed.npcs, []);
  assert.equal(resumed.link, undefined);
  assert.equal(resumed.frame.ack, 0);
  resumed.send({ type: 'command', seq: 0, command: { type: 'stop' } });
  await waitFor('invalid sequence rejection', () => resumed.error);
  assert.equal(resumed.error, 'invalid');
  console.log(
    'PASS: invitation, private RTT and command acknowledgements, local chat, voice ' +
      (available ? 'pairing' : 'unavailable fallback') +
      ', private NPC dialogue, two-player combat, aggro, shared loot, mining, leatherworking, private bags and reconnect.',
  );
} finally {
  for (const client of clients) client.socket.close();
}
