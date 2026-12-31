import { ALLY, type Skill, type SkillId, type Training } from './training';
import { heroes } from './equipment';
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

function meter(id: string) {
  const node = document.getElementById(id)!;
  const label = node.querySelector('b')!;
  let previous: number;
  let limit: number;
  return (value: number, max: number) => {
    if (previous === value && limit === max) return;
    previous = value;
    limit = max;
    label.textContent = value + ' / ' + max;
    node.setAttribute('aria-valuemax', String(max));
    node.setAttribute('aria-valuenow', String(value));
    node.style.setProperty('--fill', (100 * value) / max + '%');
  };
}

export class Spellbar {
  private health = meter('hp');
  private mana = meter('mp');
  private status = document.querySelector<HTMLElement>('#buff')!;
  private notice = document.querySelector<HTMLElement>('#notice')!;
  private tooltip = document.querySelector<HTMLElement>('#skill-tip')!;
  private bar = document.querySelector<HTMLElement>('#spells')!;
  private support = document.getElementById('support')!;
  private self = document.getElementById('support-self')!;
  private partner = document.getElementById('support-partner')!;
  private partnerHealth = document.getElementById('support-health')!;
  private recipient = -1;
  private peer = -1;
  private timer = 0;
  private current = -1;
  private attack = 0;
  private target = 0;
  private buttons: { button: HTMLButtonElement; recharge: HTMLElement; skill: Skill }[] = [];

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
    const support = skill.targeting === 'support';
    const range =
      skill.range === 0 || (support && this.recipient < 0)
        ? 'Personal'
        : skill.range === 1
          ? 'Cuerpo a cuerpo'
          : skill.range + ' casillas';
    const affinities = this.battle.targets[this.target]?.affinities;
    const hit =
      isAttack(skill.id) && affinities ? previewHit(skill.id, affinities, this.attack) : null;
    const tip =
      (support
        ? this.recipient < 0
          ? 'Para ti · '
          : this.recipient === ALLY
            ? 'Para ' + heroes[this.peer] + ' · '
            : 'Para el muñeco · '
        : '') +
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
    return { button, recharge: button.querySelector<HTMLElement>('.recharge')!, skill };
  }

  notify(message: string | null) {
    if (!message) return;
    this.timer = 1550;
    write(this.notice, message);
    this.notice.hidden = false;
  }

  update(ms: number, target = this.target, recipient = this.recipient) {
    const { battle } = this;
    const peer =
      battle.selected === 1 && (recipient < 0 || recipient === ALLY) ? battle.ally : undefined;
    const ally = peer?.hero ?? battle.targets[battle.partner];
    if (!ally) recipient = -1;
    const newRecipient = this.recipient !== recipient || this.peer !== (peer?.selected ?? -1);
    this.recipient = recipient;
    this.peer = peer?.selected ?? -1;
    if (this.support.hidden !== !ally) this.support.hidden = !ally;
    if (ally) {
      if (newRecipient || battle.selected !== this.current) {
        this.self.setAttribute('aria-pressed', String(recipient < 0));
        this.partner.setAttribute('aria-pressed', String(recipient >= 0));
        const name = peer ? heroes[peer.selected] : 'Muñeco';
        this.partner.setAttribute('aria-label', name);
        this.partner.title = 'Sanar y proteger a ' + (peer ? name : 'tu muñeco');
        this.partner.querySelector('span')!.firstChild!.textContent = name;
        const icon = this.partner.querySelector('i')!;
        icon.classList.toggle('portrait', !!peer);
        icon.style.backgroundPosition = peer
          ? ['0 0', '100% 0', '0 84.25%', '100% 84.25%'][peer.selected]
          : '';
      }
      write(
        this.partnerHealth,
        ally.hp
          ? ally.hp + ' / ' + ally.maxHp
          : 'Vuelve en ' + Math.ceil(('respawnMs' in ally ? ally.respawnMs : 0) / 1000) + ' s',
      );
    }
    const changed = battle.targets[this.target]?.affinities !== battle.targets[target]?.affinities;
    this.target = target;
    if (
      battle.selected !== this.current ||
      changed ||
      newRecipient ||
      this.attack !== battle.gear.attack
    ) {
      const focused = this.buttons.findIndex(({ button }) => button === document.activeElement);
      if (battle.selected !== this.current) this.timer = 0;
      this.current = battle.selected;
      this.attack = battle.gear.attack;
      this.tooltip.hidden = true;
      this.buttons = battle.skills.map((skill, i) => this.button(skill, i));
      this.bar.replaceChildren(...this.buttons.map(({ button }) => button));
      this.buttons[focused]?.button.focus({ preventScroll: true });
    }
    const hero = battle.hero;
    this.health(hero.hp, hero.maxHp);
    this.mana(hero.mp, hero.maxMp);
    const duration = Math.ceil(hero.shieldMs / 1000);
    const shield = hero.shield === 'ward' ? 'Barrera ' + hero.absorb : 'Escudo de maná';
    const protectiveTarget = battle.targets.find((t) => t.absorb > 0);
    const status = [
      hero.shield ? shield + ' · ' + duration + ' s' : '',
      protectiveTarget
        ? 'Muñeco · Barrera ' +
          protectiveTarget.absorb +
          ' · ' +
          Math.ceil(protectiveTarget.shieldMs / 1000) +
          ' s'
        : '',
    ]
      .filter(Boolean)
      .join('  /  ');
    write(this.status, status);
    if (this.status.hidden === !!status) this.status.hidden = !status;
    this.timer -= ms;
    const expired = this.timer <= 0;
    if (this.notice.hidden !== expired) this.notice.hidden = expired;
    this.buttons.forEach(({ button, recharge, skill }, i) => {
      const left = battle.remaining(i);
      button.classList.toggle('depleted', hero.mp < skill.cost);
      const warded =
        skill.id === 'ward' && recipient >= 0 ? !!ally.absorb : hero.shield === skill.id;
      button.classList.toggle('buffed', warded);
      const ready = left === 0;
      if (ready && recharge.hidden) return;
      const value =
        left > 1000
          ? Math.ceil(left / 1000).toString()
          : left
            ? (Math.ceil(left / 100) / 10).toFixed(1)
            : '';
      write(recharge, value);
      if (recharge.hidden !== ready) recharge.hidden = ready;
      const time = Math.ceil((left * 100) / skill.cooldown) + '%';
      if (recharge.style.getPropertyValue('--time') !== time)
        recharge.style.setProperty('--time', time);
    });
  }
}
