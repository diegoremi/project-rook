import type { Skill, SkillId, Training } from './training';
import { isAttack, previewHit } from './affinities';

export const HOTKEYS = ['Space', 'KeyR', 'KeyT', 'KeyY'];
const SHORTCUTS = ['Espacio', 'R', 'T', 'Y'];
const ICONS: Record<SkillId, number> = {
  slash: 0,
  mend: 1,
  whirl: 2,
  light: 3,
  heal: 4,
  ward: 5,
  arcane: 6,
  fire: 7,
  ice: 8,
  mana: 9,
  arrow: 10,
  rain: 11,
};

function describeHit(hit: ReturnType<typeof previewHit>) {
  const bonus =
    hit.affinity === 'weak' ? 'Muy eficaz' : hit.affinity === 'resistant' ? 'Resistido' : '';
  const damage = [bonus, hit.damage + ' de daño'].filter(Boolean).join(' · ');
  const chance = Math.round(hit.chance * 100);
  return hit.criticalDamage
    ? `${damage}\nCrítico de ${hit.criticalDamage} (${chance} %)`
    : `${damage}\n0 % de crítico`;
}

function write(node: HTMLElement, value: string) {
  if (node.textContent !== value) node.textContent = value;
}

function meter(node: HTMLElement, value: number, max: number) {
  const label = node.querySelector('b')!;
  if (label.textContent === value + ' / ' + max) return;
  label.textContent = value + ' / ' + max;
  node.setAttribute('aria-valuemax', String(max));
  node.setAttribute('aria-valuenow', String(value));
  node.style.setProperty('--fill', (100 * value) / max + '%');
}

export class Spellbar {
  private health = document.querySelector<HTMLElement>('#hp')!;
  private mana = document.querySelector<HTMLElement>('#mp')!;
  private status = document.querySelector<HTMLElement>('#buff')!;
  private notice = document.querySelector<HTMLElement>('#notice')!;
  private tooltip = document.querySelector<HTMLElement>('#skill-tip')!;
  private bar = document.querySelector<HTMLElement>('#spells')!;
  private timer = 0;
  private current = -1;
  private attack = 0;
  private target = 0;
  private buttons: HTMLButtonElement[] = [];

  constructor(
    private battle: Training,
    private cast: (i: number) => void,
  ) {
    this.update(0);
  }

  private button(skill: Skill, i: number) {
    const button = document.createElement('button');
    const icon = ICONS[skill.id];
    const area = skill.radius ? ' · Área de 3 × 3' : '';
    const range =
      skill.range === 0
        ? 'Personal'
        : skill.range === 1
          ? 'Cuerpo a cuerpo'
          : skill.range + ' casillas';
    const affinities = this.battle.targets[this.target]?.affinities;
    const hit =
      isAttack(skill.id) && affinities ? previewHit(skill.id, affinities, this.attack) : null;
    const tip =
      skill.description +
      '\n' +
      range +
      area +
      ' · ' +
      skill.cost +
      ' maná · ' +
      skill.cooldown / 1000 +
      ' s';
    const numbers = hit ? describeHit(hit) : '';
    button.type = 'button';
    button.setAttribute('aria-keyshortcuts', i === 0 ? 'Space' : SHORTCUTS[i]);
    button.setAttribute('aria-label', skill.name + ' (' + SHORTCUTS[i] + ')');
    button.setAttribute('aria-description', [tip, numbers].filter(Boolean).join('\n'));
    const reveal = () => {
      this.tooltip.textContent = tip;
      if (hit) {
        const stats = document.createElement('strong');
        stats.textContent = numbers;
        stats.dataset.affinity = hit.affinity;
        this.tooltip.append(stats);
      }
      this.tooltip.hidden = false;
    };
    const hide = () => {
      this.tooltip.hidden = true;
    };
    button.onpointerenter = (event) => {
      if (event.pointerType === 'mouse') reveal();
    };
    button.onpointerleave = hide;
    button.onfocus = () => {
      if (button.matches(':focus-visible')) reveal();
    };
    button.onblur = hide;
    button.innerHTML =
      '<span class="ability"><kbd></kbd><span class="recharge"></span></span><span class="label"></span>';
    const ability = button.querySelector<HTMLElement>('.ability')!;
    ability.style.backgroundPosition =
      ((icon % 4) * 100) / 3 + '% ' + Math.floor(icon / 4) * 50 + '%';
    if (hit && hit.affinity !== 'neutral') {
      const badge = document.createElement('span');
      badge.dataset.affinity = hit.affinity;
      badge.setAttribute('aria-hidden', 'true');
      badge.textContent =
        hit.multiplier > 1
          ? '×' + hit.multiplier
          : '−' + Math.round((1 - hit.multiplier) * 100) + '%';
      ability.append(badge);
    }
    button.querySelector('kbd')!.textContent = i === 0 ? 'Esp' : SHORTCUTS[i];
    button.querySelector('.label')!.textContent = skill.name;
    button.onclick = () => {
      hide();
      this.cast(i);
    };
    return button;
  }

  notify(message: string | null) {
    if (!message) return;
    this.timer = 1550;
    write(this.notice, message);
    this.notice.hidden = false;
  }

  update(ms: number, target = this.target) {
    const { battle } = this;
    const changed = battle.targets[this.target]?.affinities !== battle.targets[target]?.affinities;
    this.target = target;
    if (battle.selected !== this.current || changed || this.attack !== battle.gear.attack) {
      const focused = this.buttons.findIndex((button) => button === document.activeElement);
      if (battle.selected !== this.current) this.timer = 0;
      this.current = battle.selected;
      this.attack = battle.gear.attack;
      this.tooltip.hidden = true;
      this.buttons = battle.skills.map((skill, i) => this.button(skill, i));
      this.bar.replaceChildren(...this.buttons);
      this.buttons[focused]?.focus({ preventScroll: true });
    }
    const hero = battle.hero;
    meter(this.health, hero.hp, hero.maxHp);
    meter(this.mana, hero.mp, hero.maxMp);
    const duration = Math.ceil(hero.shieldMs / 1000);
    const shield = hero.shield === 'ward' ? 'Barrera ' + hero.absorb : 'Escudo de maná';
    write(this.status, hero.shield ? shield + ' · ' + duration + ' s' : '');
    if (this.status.hidden === !!hero.shield) this.status.hidden = !hero.shield;
    this.timer -= ms;
    if (this.notice.hidden !== this.timer <= 0) this.notice.hidden = this.timer <= 0;
    this.buttons.forEach((button, i) => {
      const left = battle.remaining(i);
      const skill = battle.skills[i];
      button.classList.toggle('depleted', hero.mp < skill.cost);
      button.classList.toggle('buffed', hero.shield === skill.id);
      const label = button.querySelector<HTMLElement>('.recharge')!;
      const value =
        left > 1000
          ? Math.ceil(left / 1000).toString()
          : left
            ? (Math.ceil(left / 100) / 10).toFixed(1)
            : '';
      write(label, value);
      if (left || !label.hidden) {
        label.hidden = !left;
        label.style.setProperty('--time', Math.ceil((left * 100) / skill.cooldown) + '%');
      }
    });
  }
}
