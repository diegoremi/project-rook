export const rarities = {
  common: 'Común',
  rare: 'Raro',
  veryRare: 'Muy raro',
  epic: 'Épico',
  legendary: 'Legendario',
  unique: 'Único',
} as const;
export type Rarity = keyof typeof rarities;
export const heroes = ['Guerrero', 'Sacerdote', 'Mago', 'Arquera'];
export const slots = ['head', 'weapon', 'chest', 'shield', 'legs', 'feet'] as const;
export type Slot = (typeof slots)[number];
export const slotNames: Record<Slot, string> = {
  head: 'Casco',
  weapon: 'Arma',
  chest: 'Peto',
  shield: 'Escudo',
  legs: 'Piernas',
  feet: 'Botas',
};
export type GearStats = { attack: number; defense: number; speed: number };
type Piece = GearStats & {
  name: string;
  frame: number;
  rarity: Rarity;
  max: 1;
  slot: Slot;
  classes: readonly number[];
};
const all = [0, 1, 2, 3],
  knight = [0],
  hunter = [3],
  casters = [1, 2],
  cleric = [1],
  mage = [2];
function piece(
  frame: number,
  name: string,
  rarity: Rarity,
  slot: Slot,
  classes: readonly number[],
  power: number,
  speed = 0,
): Piece {
  return {
    frame,
    name,
    rarity,
    slot,
    classes,
    max: 1,
    attack: slot === 'weapon' ? power : 0,
    defense: slot === 'weapon' ? 0 : power,
    speed,
  };
}

// The two halves of the atlas are the armories of the western and eastern lairs.
export const equipment = {
  steelSword: piece(0, 'Espada de la guardia', 'common', 'weapon', knight, 5),
  ironAxe: piece(1, 'Hacha del leñador', 'rare', 'weapon', knight, 8),
  warMace: piece(2, 'Mazo de la fortaleza', 'veryRare', 'weapon', [0, 1], 11),
  elmBow: piece(3, 'Arco de olmo', 'common', 'weapon', hunter, 5),
  oakCrossbow: piece(4, 'Ballesta de asedio', 'veryRare', 'weapon', hunter, 11),
  iceStaff: piece(5, 'Báculo de escarcha', 'rare', 'weapon', casters, 8),
  steelHelm: piece(6, 'Yelmo de la guardia', 'rare', 'head', knight, 1),
  steelPlate: piece(7, 'Coraza de la guardia', 'veryRare', 'chest', knight, 2),
  chainLegs: piece(8, 'Grebas de malla', 'common', 'legs', knight, 1),
  leafHood: piece(9, 'Capucha del bosque', 'rare', 'head', hunter, 1),
  hideVest: piece(10, 'Peto de cazadora', 'veryRare', 'chest', hunter, 2),
  hideLegs: piece(11, 'Pantalones de caza', 'common', 'legs', hunter, 1),
  skyHood: piece(12, 'Capucha celeste', 'rare', 'head', casters, 1),
  skyRobe: piece(13, 'Túnica del alba', 'veryRare', 'chest', casters, 2),
  silkLegs: piece(14, 'Pantalones de seda', 'common', 'legs', casters, 1),
  towerShield: piece(15, 'Escudo del centinela', 'rare', 'shield', all, 2),
  leatherBoots: piece(16, 'Botas de cuero', 'common', 'feet', all, 1),
  dawnScepter: piece(17, 'Cetro del alba', 'veryRare', 'weapon', cleric, 11),
  sunSword: piece(18, 'Filo del primer sol', 'unique', 'weapon', knight, 22),
  emberAxe: piece(19, 'Hacha del volcán', 'legendary', 'weapon', knight, 18),
  basaltMace: piece(20, 'Mazo de obsidiana', 'epic', 'weapon', [0, 1], 14),
  thornBow: piece(21, 'Arco de la luna verde', 'legendary', 'weapon', hunter, 18),
  wyrmCrossbow: piece(22, 'Perforadragones', 'unique', 'weapon', hunter, 22),
  voidStaff: piece(23, 'Báculo del eclipse', 'unique', 'weapon', mage, 22),
  magmaHelm: piece(24, 'Yelmo de la caldera', 'epic', 'head', knight, 2),
  magmaPlate: piece(25, 'Coraza del Magno', 'legendary', 'chest', knight, 3),
  magmaLegs: piece(26, 'Grebas de lava', 'epic', 'legs', knight, 2),
  jadeHood: piece(27, 'Capucha de jade', 'epic', 'head', hunter, 2),
  jadeVest: piece(28, 'Peto de la espesura', 'legendary', 'chest', hunter, 3),
  jadeLegs: piece(29, 'Pantalones de la senda', 'epic', 'legs', hunter, 2),
  duskHood: piece(30, 'Capucha del ocaso', 'epic', 'head', casters, 2),
  duskRobe: piece(31, 'Túnica de las estrellas', 'legendary', 'chest', casters, 3),
  duskLegs: piece(32, 'Pantalones del ocaso', 'epic', 'legs', casters, 2),
  sunShield: piece(33, 'Escudo del sol eterno', 'legendary', 'shield', all, 3),
  hasteBoots: piece(34, 'Botas de celeridad', 'legendary', 'feet', all, 1, 25),
  haloScepter: piece(35, 'Cetro del último amanecer', 'unique', 'weapon', cleric, 22),
};
export type EquipmentId = keyof typeof equipment;
export function gear(id: string): Piece | undefined {
  return Object.hasOwn(equipment, id) ? equipment[id as EquipmentId] : undefined;
}
export function dropsFor(source: number, first: boolean) {
  return (Object.keys(equipment) as EquipmentId[])
    .filter((id) => {
      const { rarity } = equipment[id];
      if (rarity === 'unique') return source === 1 && first;
      const magno = rarity === 'epic' || rarity === 'legendary';
      return magno === (source === 1);
    })
    .sort(
      (a, b) =>
        Object.keys(rarities).indexOf(equipment[a].rarity) -
        Object.keys(rarities).indexOf(equipment[b].rarity),
    );
}
