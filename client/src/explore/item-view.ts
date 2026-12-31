import { gear, heroes, rarities, slots, slotNames, type Slot, type GearStats } from './equipment';
import { goods, type Item, type Pack, type Stack } from './loot';

export function icon(item: Item) {
  const frame = goods[item].frame,
    side = gear(item) ? 6 : 4;
  const column = ((frame % side) * 100) / (side - 1);
  const row = (Math.floor(frame / side) * 100) / (side - 1);
  return `<i aria-hidden="true" class="bag-art ${side === 6 ? 'gear-art' : ''}" style="background-position:${column}% ${row}%"></i>`;
}
export function command(action: string, label: string, path: string) {
  return `<button type="button" class="bag-command" data-act="${action}" title="${label}" aria-label="${label}">
    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg></button>`;
}

const outlines: Record<Slot, string> = {
  head: 'M4 18V10a8 8 0 1 1 16 0v8l-5 3v-8h2v-3H7v3h2v8z',
  chest: 'M8 3 2 6l2 5 3-1-1 10 6 1 6-1-1-10 3 1 2-5-6-3q-4 6-8 0Z',
  legs: 'M6 3h12l2 17-6 1-2-11-2 11-6-1zM6 6h12',
  feet: 'M9 2h10l-2 11 1 7h-5l-1-2-3 2H2v-4l7-4zM8 6h11',
  weapon: 'M8 13 17 3l5-1-1 5-10 9M5 11l8 8m-5-4-6 6 2 1 6-5',
  shield: 'M12 2 3 5v6q0 6 9 11 9-5 9-11V5zM12 3v18M4 10h16',
};
function emptySlot(slot: Slot) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${outlines[slot]}"/></svg>`;
}
export function classes(id: Item) {
  const spec = gear(id);
  if (!spec) return '';
  return spec.classes.length === heroes.length
    ? 'Todas las clases'
    : spec.classes.map((c) => heroes[c]).join(' / ');
}
function bonus(stats: GearStats) {
  return [
    stats.attack ? '+' + stats.attack + ' ataque' : '',
    stats.defense ? '+' + stats.defense + ' defensa' : '',
    stats.speed ? '+' + stats.speed + ' % velocidad' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

function quantity(item: Stack) {
  return item.inside
    ? item.inside.filter(Boolean).length + '/' + item.inside.length
    : item.count > 1
      ? String(item.count)
      : '';
}

export function details(item: Stack, hero: number) {
  const { id } = item,
    spec = gear(id),
    def = goods[id];
  const fits = spec?.classes.includes(hero);
  const content = spec
    ? bonus(spec)
    : item.inside
      ? 'Contenedor · ' + quantity(item)
      : item.count > 1
        ? 'Cantidad · ' + item.count
        : '';
  return `<div class="item-details" data-rarity="${def.rarity}">${icon(id)}<div><strong>${def.name}</strong>
  <small>${rarities[def.rarity]}${spec ? ' · ' + slotNames[spec.slot] : ''}</small>
  ${content ? '<span>' + content + '</span>' : ''}
  ${spec ? '<span class="' + (fits ? '' : 'restricted') + '">' + classes(id) + '</span>' : ''}</div></div>`;
}

export function cell(item: Stack | null, i: number, hero: number, selected?: Stack, slot?: Slot) {
  const label = slot ? slotNames[slot] : 'Casilla vacía';
  if (!item)
    return `<button type="button" class="bag-cell" data-slot="${i}" aria-label="${label}" title="${label}">${slot ? emptySlot(slot) : ''}</button>`;
  const { id } = item,
    def = goods[id],
    spec = gear(id),
    amount = quantity(item);
  const tip = [
    def.name,
    amount,
    rarities[def.rarity],
    spec && slotNames[spec.slot],
    spec && bonus(spec),
    classes(id),
  ]
    .filter(Boolean)
    .join(' · ');
  const restricted = spec && !spec.classes.includes(hero);
  return `<button type="button" draggable="true" data-slot="${i}" data-rarity="${def.rarity}" class="bag-cell"
    aria-pressed="${selected === item}" aria-label="${slot ? 'Quitar ' + label + ' · ' : ''}${tip}" title="${tip}">
    ${icon(id)}${amount ? '<b>' + amount + '</b>' : ''}${restricted ? '<span class="unusable" aria-hidden="true">×</span>' : ''}</button>`;
}

export function paperDoll(worn: Pack, hero: number, stats: GearStats, selected?: Stack) {
  const order = [0, 2, 4, 1, 3, 5];
  const list = order
    .map((i) => {
      const slot = slots[i];
      const ready = selected && gear(selected.id);
      const match = ready?.slot === slot && ready.classes.includes(hero);
      return `<div class="wear-slot ${match ? 'fits' : ''}">${cell(worn[i], i, hero, selected, slot)}<small>${slotNames[slot]}</small></div>`;
    })
    .join('');
  return `<div class="paper-doll" data-side="gear" aria-label="Equipo de ${heroes[hero]}">
    ${list}
    <div class="wear-hero"><div class="hero-art" style="background-position:0 ${(hero * 500) / 19}%"></div></div>
  </div>
  <div class="bonuses">
    <span title="Ataque adicional">ATQ <b>+${stats.attack}</b></span>
    <span title="Defensa adicional">DEF <b>+${stats.defense}</b></span>
    <span title="Velocidad adicional">VEL <b>+${stats.speed}%</b></span>
  </div>`;
}
