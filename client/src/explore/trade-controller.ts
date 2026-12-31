import type { DuoClient } from './duo-client';
import type { Expedition } from './expedition';
import type { InventoryStore } from './inventory-store';
import { TradeField } from './trade-field';
import { TradeSession, type Trader, type TradeResult } from './trade-session';
import { inReach, type Site, type TradeAction } from './trades';

/** Connect the same controls to either the online room or the local demo.
 * The browser never resolves jobs or consumes ingredients in online play. */
export class TradeController {
  readonly field: TradeField;
  private readonly local?: TradeSession;
  private pending?: { site: Site; deadline: number; crossing: boolean };

  constructor(
    private readonly trip: Expedition,
    private readonly store: InventoryStore,
    private readonly duo: DuoClient,
    private readonly stop: () => void,
    private readonly notify: (message: string) => void,
    private readonly changed: () => void,
    reduced: boolean,
  ) {
    this.field = new TradeField({
      loot: () => store.loot,
      hero: () => trip.active.encounter.battle.selected,
      tile: () => trip.active.motion.tile,
      visit: (site) => this.visit(site),
      send: (action) => this.send(action),
      stop,
      notify,
      reduced,
    });
    if (duo.trades) {
      duo.trades.onEvent = (view, notice) => this.field.sync(view, notice);
      if (duo.trades.latest) this.field.sync(duo.trades.latest);
    } else if (!duo.online && !store.hosted) this.local = new TradeSession();
  }

  refresh() {
    if (this.local) {
      const meals = this.store.loot.skills.map((s) => s.meal);
      this.trip.active.encounter.battle.setMeals(meals);
      this.duo.localMeals?.(meals);
    }
    this.field.refresh();
  }

  reset() {
    this.pending = undefined;
    this.field.close();
    this.field.sync({ now: Date.now(), busy: [] });
  }

  dispose() {
    if (this.duo.trades) this.duo.trades.onEvent = undefined;
    this.field.dispose();
  }

  private actor(): Trader {
    const {
      motion,
      encounter: { battle },
    } = this.trip.active;
    return {
      id: 0,
      selected: battle.selected,
      tile: motion.tile,
      below: this.trip.below,
      hero: battle.hero,
      progress: motion.progress,
    };
  }

  private apply(result: TradeResult, now: number) {
    if (!this.local || !(result.refresh || result.changed || result.notice)) return;
    let notice = result.notice;
    if (result.changed) {
      const saved = this.store.saveTrade();
      this.changed();
      if (saved !== 'ok')
        notice =
          saved === 'conflict'
            ? 'El inventario cambió en otra pestaña. Inténtalo de nuevo.'
            : 'No se pudo guardar. Vuelve a intentarlo.';
    }
    this.field.sync(this.local.view(0, now), notice);
  }

  send(action: TradeAction) {
    if (this.local) {
      const now = Date.now();
      this.apply(this.local.act(this.store.loot, this.actor(), action, now), now);
    } else if (!this.duo.trades?.send(action)) {
      this.field.say('Espera a que la sala vuelva a conectarse.');
    }
  }

  get crossing() {
    return !!this.pending?.crossing;
  }

  cancelRoute() {
    this.pending = undefined;
    if (this.field.visible) this.field.close();
  }

  visit(site: Site) {
    this.stop();
    const crossing = site.below !== this.trip.below;
    const { motion, world } = this.trip.active;
    const target = crossing ? world.stair : site.stand;
    if (!motion.moving && inReach(site, { tile: motion.tile, below: this.trip.below })) {
      motion.face(site.tile);
      this.field.open(site);
      return;
    }
    if (!motion.goTo(target.x, target.y))
      return this.notify('No hay ruta hasta ' + site.name + '.');
    this.pending = { site, deadline: performance.now() + 20000, crossing };
    if (motion.target) this.duo.send({ type: 'go', tile: motion.target });
  }

  update(time: number, damaged: boolean) {
    if (this.local?.hasJob(0)) {
      const now = Date.now();
      this.apply(this.local.tick(this.store.loot, this.actor(), now, damaged), now);
    }
    if (this.pending) {
      const { site, deadline, crossing } = this.pending;
      const { motion } = this.trip.active;
      if (time > deadline) {
        this.pending = undefined;
        this.notify('No se pudo llegar a ' + site.name + '.');
      } else if (crossing && this.trip.below === site.below) {
        this.visit(site);
      } else if (
        !motion.moving &&
        !motion.target &&
        inReach(site, { tile: motion.tile, below: this.trip.below })
      ) {
        this.pending = undefined;
        motion.face(site.tile);
        this.field.open(site);
      }
    }
    this.field.render(time);
  }
}
