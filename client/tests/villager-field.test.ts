import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { DuoClient, type NpcChannel } from '../src/explore/duo-client';
import { Expedition } from '../src/explore/expedition';
import { surface } from '../src/explore/havenreach';
import { distance } from '../src/explore/motion';
import { VillagerField } from '../src/explore/villager-field';
import { villagers } from '../src/explore/villagers';

class Client extends DuoClient {
  override send = vi.fn();
  override close = vi.fn();
}

describe('Visiting villagers', () => {
  let trip: Expedition;
  let duo: Client;
  let field: VillagerField;
  let panel: HTMLDialogElement;
  const [bran, , guard] = villagers;
  const camera = {
    width: 1200,
    height: 800,
    scrollX: 0,
    scrollY: 0,
    zoom: 1,
  } as Phaser.Cameras.Scene2D.Camera;
  const render = () => field.render(camera, performance.now());

  function mount() {
    field = new VillagerField(duo, trip, () => trip.cancel(), vi.fn(), false);
    panel = document.querySelector('#villager-panel')!;
    panel.showModal = () => {
      panel.open = true;
    };
    panel.close = () => {
      panel.open = false;
    };
    render();
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    document.body.innerHTML = '<main id="world"></main>';
    duo = new Client();
    trip = new Expedition();
  });
  afterEach(() => {
    field.dispose();
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  it.each(villagers)(
    'finds a valid approach from spawn without crossing the entrance for $id',
    (npc) => {
      mount();
      field.visit(npc);
      const { motion } = trip.active;
      expect(motion.target).not.toEqual(surface.stair);
      expect(motion.target).not.toEqual(surface.landing);
      for (let i = 0; i < 40 && motion.target; i++) {
        motion.update(100);
        render();
        expect(trip.atStairs()).toBe(false);
        expect(document.getElementById('villager-caption')!.hidden).toBe(true);
      }
      expect(distance(motion.tile, npc.tile)).toBe(1);
      expect(panel.open).toBe(true);
      expect(panel.textContent).toContain(npc.lines.hello1);
      document.getElementById('villager-topic2')!.click();
      vi.advanceTimersByTime(310);
      expect(panel.textContent).toContain(npc.lines.topic2a);
      document.getElementById('villager-bye')!.click();
      render();
      expect(panel.open).toBe(false);
      expect(document.getElementById('villager-caption')!.textContent).toContain(npc.lines.bye);
    },
  );

  it('uses server replies, ignores stale cues, and closes immediately on disconnect', () => {
    const channel: NpcChannel = { send: vi.fn(() => true) };
    duo.online = {};
    duo.npcs = channel;
    mount();
    field.visit();
    trip.active.motion.update(2000);
    render();
    expect(channel.send).toHaveBeenCalledWith({ type: 'npc', id: guard.id, action: 'talk' });
    expect(panel.open).toBe(false);
    channel.onEvent!({ type: 'npc', id: bran.id, line: 'hello1' });
    expect(panel.open).toBe(false);
    channel.onEvent!({ type: 'npc', id: guard.id, line: 'wounded' });
    expect(panel.textContent).toContain(guard.lines.wounded);
    document.getElementById('villager-topic2')!.click();
    channel.onDisconnect!();
    vi.advanceTimersByTime(500);
    expect(channel.send).toHaveBeenCalledTimes(1);
    expect(panel.open).toBe(false);
    expect(panel.textContent).not.toContain(guard.lines.wounded);
  });

  it('does not fall back to local dialogue on an older Worker or reopen after movement cancels', () => {
    duo.online = {};
    mount();
    field.visit(bran);
    expect(duo.send).not.toHaveBeenCalled();
    field.dispose();
    duo.online = undefined;
    mount();
    field.visit(bran);
    field.cancel();
    trip.active.motion.update(2000);
    render();
    expect(panel.open).toBe(false);
  });
});
