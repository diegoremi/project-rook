import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Communications } from '../src/explore/communications';
import { DuoPanel } from '../src/explore/duo-panel';
import { Loot } from '../src/explore/loot';
import { openLobby } from '../src/explore/online-lobby';
import type { OnlineRoom } from '../src/explore/online-room';
import type { ClientMessage, Join, ServerMessage } from '../src/explore/room-protocol';
import { DuoWorld } from '../src/explore/duo';

const id = '11111111-1111-4111-8111-111111111111';
const invite = '22222222-2222-4222-8222-222222222222';
const sockets: Socket[] = [];
const snapshot = { revision: 0, inventory: new Loot().serialize() };
class Socket {
  static OPEN = 1;
  readyState = 1;
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (event: { data: string }) => void;
  sent: ClientMessage[] = [];
  constructor(readonly url: string) {
    sockets.push(this);
  }
  join() {
    this.onopen?.();
    return this.sent[0] as Join;
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  emit(data: ServerMessage) {
    this.onmessage?.({ data: JSON.stringify(data) });
  }
  close() {
    this.readyState = 3;
    this.onclose?.();
  }
}
const lobby = () => document.querySelector<HTMLDialogElement>('#lobby')!;
const first = () => lobby().querySelector('button')!;

describe('Private online duo', () => {
  const start = vi.fn<(room: OnlineRoom) => void>();
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', Socket);
    vi.stubGlobal('fetch', vi.fn());
    Object.assign(HTMLDialogElement.prototype, {
      showModal(this: HTMLDialogElement) {
        this.open = true;
      },
      close(this: HTMLDialogElement) {
        this.open = false;
      },
    });
    document.body.innerHTML =
      '<header></header><dialog id="guide"><form><dl><dt id="duo-help"></dt><dd></dd><dt id="inventory-help"></dt><dd></dd></dl></form></dialog>';
  });
  afterEach(() => {
    window.dispatchEvent(new Event('pagehide'));
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    sockets.length = 0;
    start.mockClear();
    history.replaceState(null, '', '/');
    localStorage.clear();
    document.body.replaceChildren();
  });

  it('negotiates trades per socket, uses confirmed bag revisions and never replays on reconnect', () => {
    openLobby(start);
    first().click();
    const socket = sockets[0];
    socket.join();
    socket.emit({ type: 'welcome', seat: 0, trades: true, ...snapshot });
    expect(socket.sent.at(-1)).toEqual({ type: 'trade-ready' });
    const room = start.mock.calls[0][0];
    const receive = vi.fn();
    room.trades!.onEvent = receive;
    socket.emit({ type: 'inventory', inventory: snapshot.inventory, revision: 8 });
    const action = { type: 'start', site: 'dock' } as const;
    expect(room.trades!.send(action)).toBe(true);
    expect(socket.sent.at(-1)).toEqual({ type: 'trade', action, revision: 8 });
    const view = {
      now: 3000,
      busy: [],
      job: { phase: 'waiting', site: 'dock', until: 0 },
    } as const;
    socket.emit({ type: 'trade', view: { ...view, busy: [] } });
    expect(receive).toHaveBeenCalledWith(view, undefined);
    socket.close();
    expect(room.trades!.latest).toBeUndefined();
    expect(room.trades!.send(action)).toBe(false);
    vi.advanceTimersByTime(500);
    sockets[1].join();
    sockets[1].emit({ type: 'welcome', seat: 0, ...snapshot });
    expect(room.trades!.send(action)).toBe(false);
    expect(sockets[1].sent).toHaveLength(1);
  });

  it('sequences sent commands per connection and only probes workers advertising the extension', () => {
    openLobby(start);
    first().click();
    const socket = sockets[0];
    socket.join();
    socket.emit({ type: 'welcome', seat: 0, probe: true, ...snapshot });
    const room = start.mock.calls[0][0];
    room.onReset = vi.fn();
    const probe = room.probe!;
    probe.onEcho = vi.fn();
    expect(probe.send(7)).toBe(true);
    expect(socket.sent.at(-1)).toEqual({ type: 'probe', id: 7 });
    socket.emit({ type: 'echo', id: 7 });
    expect(probe.onEcho).toHaveBeenCalledWith(7);
    room.send({ type: 'steer', x: 1, y: 0 });
    room.send({ type: 'steer', x: 0, y: 0 });
    room.send({ type: 'stop' });
    expect(socket.sent.slice(-3)).toEqual([
      { type: 'command', seq: 1, command: { type: 'steer', x: 1, y: 0 } },
      { type: 'command', seq: 2, command: { type: 'steer', x: 0, y: 0 } },
      { type: 'command', seq: 3, command: { type: 'stop' } },
    ]);
    const game = new DuoWorld();
    const hero = game.join()!;
    socket.emit({ type: 'frame', frame: { ...game.tick(25).get(hero)!, ack: 3 } });
    socket.close();
    expect(room.take()).toBeUndefined();
    expect(room.onReset).toHaveBeenCalledTimes(1);
    expect(room.probe).toBeUndefined();
    const before = socket.sent.length;
    room.send({ type: 'stop' });
    expect(socket.sent).toHaveLength(before);
    vi.advanceTimersByTime(500);
    sockets[1].join();
    sockets[1].emit({ type: 'welcome', seat: 0, ...snapshot });
    expect(room.probe).toBeUndefined();
    room.send({ type: 'stop' });
    expect(sockets[1].sent.at(-1)).toEqual({ type: 'command', command: { type: 'stop' }, seq: 1 });
  });

  it('shares only the invitation, supports manual copy and retires the link after the guest joins', async () => {
    openLobby(start);
    expect(first().textContent).toBe('Crear partida');
    first().click();
    const socket = sockets[0];
    const request = socket.join();
    expect(request).toMatchObject({ type: 'join', create: true, version: 1 });
    expect(request.invite).not.toBe(request.token);
    socket.emit({ type: 'welcome', seat: 0, invite: request.invite, ...snapshot });
    const room = start.mock.calls[0][0];
    expect(socket.url).toMatch('/api/rooms/' + room.id);
    expect(location.hash).toBe('#sala=' + room.id);
    expect(room.online.invitation).toBe(location.href + '&invitar=' + request.invite);
    expect(room.online.invitation).not.toContain(request.token);
    expect(lobby().open).toBe(false);
    const panel = new DuoPanel({ support: vi.fn(), follow: vi.fn(), auto: vi.fn() }, room.online);
    panel.update(undefined, false, false, false, false, false, 'waiting');
    const button = document.querySelector<HTMLButtonElement>('.rook-invite')!;
    expect(button.hidden).toBe(false);
    button.click();
    await Promise.resolve();
    const input = document.querySelector('input')!;
    expect(input.value).toBe(room.online.invitation);
    expect(input.hidden).toBe(false);
    const game = new DuoWorld();
    const hero = game.join()!;
    game.join();
    socket.emit({ type: 'frame', frame: game.tick(25).get(hero)! });
    expect(room.online.invitation).toBeUndefined();
    panel.update(room.take()?.peer, false, false, false, false, false, room.state);
    expect(button.hidden).toBe(true);
    expect(input.value).toBe('');
    panel.dispose();
  });

  it('redeems an invite, strips it from history, reconnects by private token and stops when replaced', () => {
    history.replaceState(null, '', '#sala=' + id + '&invitar=' + invite);
    openLobby(start);
    const s = sockets[0];
    const join = s.join();
    expect(join.invite).toBe(invite);
    expect(join.create).toBeUndefined();
    s.emit({ type: 'welcome', seat: 1, ...snapshot });
    expect(start.mock.calls[0][0].online.invitation).toBeUndefined();
    expect(location.hash).toBe('#sala=' + id);
    s.emit({ type: 'ping' });
    expect(s.sent[1]).toEqual({ type: 'pong' });
    s.close();
    expect(lobby().open).toBe(true);
    vi.advanceTimersByTime(500);
    expect(sockets[1].join()).toEqual({ type: 'join', version: 1, token: join.token });
    sockets[1].emit({ type: 'welcome', seat: 1, ...snapshot });
    expect(start).toHaveBeenCalledTimes(1);
    expect(lobby().open).toBe(false);
    sockets[1].emit({ type: 'error', reason: 'replaced' });
    expect(lobby().textContent).toContain('otra pestaña');
    vi.advanceTimersByTime(60_000);
    expect(sockets.length).toBe(2);
  });

  it('keeps nearby chat transient and follows the worker capability on reconnect', () => {
    openLobby(start);
    first().click();
    const s = sockets[0];
    s.join();
    s.emit({ type: 'welcome', seat: 0, voiceAvailable: false, ...snapshot });
    const room = start.mock.calls[0][0];
    const channel = room.comms!;
    const world = new DuoWorld();
    const me = world.join()!;
    const peer = world.join()!;
    s.emit({ type: 'frame', frame: world.tick(50).get(me)! });
    vi.spyOn(performance, 'now').mockImplementation(() => Date.now());
    const comms = new Communications(channel, vi.fn());
    const input = document.querySelector<HTMLInputElement>('#chat-input')!;
    const mode = document.querySelector<HTMLSelectElement>('#voice-mode')!;
    const bubble = document.querySelector<HTMLElement>('.speech:not(.mine)')!;
    const log = document.querySelector<HTMLElement>('[role=log]')!;
    const chat = { type: 'chat', text: '¿Nos vamos?', range: 'say' } as const;
    expect(mode.disabled).toBe(true);
    input.value = chat.text;
    input.form!.requestSubmit();
    expect(s.sent.at(-1)).toEqual(chat);
    expect(log.textContent).not.toContain(chat.text);
    s.emit({ ...chat, from: me, selected: 0, delivered: 0 });
    expect(log.textContent).toContain('Nadie más');
    s.emit({ ...chat, text: 'Vamos', from: peer, selected: 1, delivered: 1 });
    expect(log.textContent).toContain('Sacerdote Vamos');
    expect(bubble.textContent).toBe('Vamos');
    vi.advanceTimersByTime(5000);
    comms.render(
      { scrollX: 0, scrollY: 0, zoom: 1, width: 640, height: 480 },
      { x: 120, y: 240 },
      { x: 140, y: 240 },
    );
    expect(bubble.hidden).toBe(true);
    document.querySelector<HTMLButtonElement>('#chat-mute')!.click();
    s.emit({ ...chat, text: 'oculto', from: peer, selected: 1, delivered: 1 });
    expect(log.textContent).not.toContain('oculto');
    s.close();
    expect(channel.frame).toBeUndefined();
    expect(channel.send(chat)).toBe(false);
    vi.advanceTimersByTime(500);
    sockets[1].join();
    sockets[1].emit({ type: 'welcome', seat: 0, voiceAvailable: true, ...snapshot });
    expect(mode.disabled).toBe(false);
    expect(mode.value).toBe('off');
    expect(sockets[1].sent).toHaveLength(1);
    comms.dispose();
    expect(document.querySelector('.speech, #comms, #comms-panel')).toBeNull();
  });

  it('retries a pending invitation using the same key if its first reply is lost', () => {
    history.replaceState(null, '', '#sala=' + id + '&invitar=' + invite);
    openLobby(start);
    const initial = sockets[0].join();
    sockets[0].close();
    vi.advanceTimersByTime(500);
    expect(sockets[1].join()).toEqual(initial);
    sockets[1].emit({ type: 'welcome', seat: 1, ...snapshot });
    expect(location.hash).toBe('#sala=' + id);
    expect(start).toHaveBeenCalledOnce();
  });

  it('does not offer a stale host invitation after the guest claims it while the host is offline', () => {
    openLobby(start);
    first().click();
    const request = sockets[0].join();
    sockets[0].emit({ type: 'welcome', seat: 0, invite: request.invite, ...snapshot });
    const room = start.mock.calls[0][0];
    expect(room.online.invitation).toContain('&invitar=');
    sockets[0].close();
    expect(room.online.invitation).toBeUndefined();
    vi.advanceTimersByTime(500);
    expect(sockets[1].join()).toEqual({ type: 'join', version: 1, token: request.token });
    sockets[1].emit({ type: 'welcome', seat: 0, ...snapshot });
    expect(room.online.invitation).toBeUndefined();
    expect(start).toHaveBeenCalledOnce();
  });

  it('resumes the saved room from the home page, without creating a new game', () => {
    localStorage.setItem('project-rook.duo.last', id);
    localStorage.setItem('project-rook.duo.' + id, invite);
    openLobby(start);
    expect(first().textContent).toBe('Continuar');
    first().click();
    expect(sockets[0].join()).toEqual({ type: 'join', version: 1, token: invite });
    sockets[0].emit({ type: 'welcome', seat: 0, ...snapshot });
    expect(start.mock.calls[0][0].online.invitation).toBeUndefined();
    expect(location.hash).toBe('#sala=' + id);
  });

  it('rejects invalid links before opening sockets and never enters solo mode', () => {
    history.replaceState(null, '', '#sala=' + id + '&invitar=bogus');
    openLobby(start);
    expect(sockets).toHaveLength(0);
    expect(start).not.toHaveBeenCalled();
    expect(lobby().textContent).toContain('El enlace no es válido');
  });

  it('applies remote changes, waits for acknowledgements and does not replay a transfer on reconnect', async () => {
    openLobby(start);
    first().click();
    const s = sockets[0];
    s.join();
    s.emit({ type: 'welcome', seat: 0, ...snapshot });
    const room = start.mock.calls[0][0];
    const { store } = room;
    const changed = vi.fn();
    store.watch(changed, new AbortController().signal);
    const transfer = { type: 'take', body: 0, to: { side: 'pack', id: 0 } } as const;
    const firstAction = store.commit(transfer);
    expect(s.sent[1]).toEqual({ type: 'inventory', revision: 0, action: transfer });
    const loot = new Loot();
    loot.drop(0, () => 0.5);
    const update = { type: 'inventory', revision: 1, inventory: loot.serialize() } as const;
    s.emit(update);
    expect(changed).toHaveBeenCalledOnce();
    expect(store.loot.corpses).toHaveLength(1);
    expect(await store.refresh()).toBe(true);
    expect(await store.refresh()).toBe(false);
    s.emit({ ...update, result: 'conflict' });
    expect(await firstAction).toBe('conflict');
    const unconfirmed = store.commit(transfer);
    expect(s.sent[2]).toEqual({ type: 'inventory', revision: 1, action: transfer });
    s.close();
    await expect(unconfirmed).rejects.toBeUndefined();
    vi.advanceTimersByTime(500);
    sockets[1].join();
    sockets[1].emit({ type: 'welcome', seat: 0, revision: 1, inventory: update.inventory });
    expect(sockets[1].sent).toHaveLength(1);
    expect(fetch).not.toHaveBeenCalled();
    expect(localStorage.getItem('project-rook.explore.loot.v2')).toBeNull();
  });
});
