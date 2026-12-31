import { HubConnectionBuilder, type HubConnection } from '@microsoft/signalr';
import { afterEach, expect, it, vi } from 'vitest';
import { ConnectionManager, type GameEvents } from '../src/networking/connection-manager';

afterEach(() => {
  vi.restoreAllMocks();
});

it('routes each SignalR message once to the current scene, including NPC rejections', () => {
  const hub = {
    on: vi.fn<(name: string, callback: (event: unknown) => void) => void>(),
    onclose: vi.fn<(callback: () => void) => void>(),
    onreconnecting: vi.fn<(callback: () => void) => void>(),
    onreconnected: vi.fn<(callback: () => void) => void>(),
  };
  vi.spyOn(HubConnectionBuilder.prototype, 'build').mockReturnValue(
    hub as unknown as HubConnection,
  );
  const onStateChange = vi.fn();
  const connection = new ConnectionManager({ onStateChange });
  const previous = vi.fn();
  const current = {
    onPlayerMoved: vi.fn(),
    onShopRejected: vi.fn(),
    onReconnected: vi.fn(),
    onDisconnected: vi.fn(),
  };
  connection.setGameEvents({ onPlayerMoved: previous } as unknown as GameEvents);
  connection.setGameEvents(current as unknown as GameEvents);

  const move = { x: 1, y: 2 };
  for (const [name, handler] of hub.on.mock.calls) {
    if (name === 'PlayerMoved') handler(move);
    if (name === 'NpcRejected' || name === 'ShopRejected') handler({ reason: name });
  }
  expect(previous).not.toHaveBeenCalled();
  expect(current.onPlayerMoved.mock.calls).toEqual([[move]]);
  expect(current.onShopRejected).toHaveBeenCalledTimes(2);
  expect(current.onShopRejected).toHaveBeenCalledWith({ reason: 'NpcRejected' });
  expect(current.onShopRejected).toHaveBeenCalledWith({ reason: 'ShopRejected' });

  for (const [callback] of hub.onreconnecting.mock.calls) callback();
  for (const [callback] of hub.onreconnected.mock.calls) callback();
  for (const [callback] of hub.onclose.mock.calls) callback();
  expect(onStateChange.mock.calls).toEqual([['Reconnecting'], ['Connected'], ['Disconnected']]);
  expect(current.onReconnected).toHaveBeenCalledTimes(1);
  expect(current.onDisconnected).toHaveBeenCalledTimes(1);
});
