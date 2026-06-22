import type { AccountInfo, CharacterSummary } from '../networking/contracts';
import { AuthApiError, type AuthClient } from '../networking/auth-client';

export interface CharacterPanelHandlers {
  onCharacterSelected(character: CharacterSummary): void;
  onLogout(): void;
}

export class CharacterPanel {
  constructor(
    private readonly root: HTMLElement,
    private readonly client: AuthClient,
    private readonly account: AccountInfo,
    private readonly handlers: CharacterPanelHandlers,
  ) {}

  public async mount(): Promise<void> {
    const nameEl = document.getElementById('character-account-name');
    if (nameEl) {
      nameEl.textContent = `${this.account.displayName}`;
    }

    const logoutBtn = document.getElementById('character-logout');
    logoutBtn?.addEventListener('click', () => this.handlers.onLogout());

    const form = document.getElementById('character-create-form') as HTMLFormElement | null;
    form?.addEventListener('submit', (event) => {
      void this.handleCreate(event);
    });

    await this.refresh();
  }

  public show(): void {
    this.root.style.display = 'flex';
  }

  public hide(): void {
    this.root.style.display = 'none';
  }

  private async refresh(): Promise<void> {
    const list = document.getElementById('character-list');
    if (!list) {
      return;
    }

    list.innerHTML = '<div class="character-list__empty">Loading...</div>';

    try {
      const characters = await this.client.listCharacters(this.account.token);
      this.renderList(list, characters);
    } catch (error) {
      const message =
        error instanceof AuthApiError ? error.reason : 'Could not load characters.';
      list.innerHTML = `<div class="character-list__error">${message}</div>`;
    }
  }

  private renderList(list: HTMLElement, characters: CharacterSummary[]): void {
    list.innerHTML = '';

    if (characters.length === 0) {
      list.innerHTML = '<div class="character-list__empty">No characters yet. Create one below.</div>';
      return;
    }

    for (const character of characters) {
      const entry = document.createElement('div');
      entry.className = 'character-list__entry';
      entry.tabIndex = 0;

      const nameEl = document.createElement('div');
      nameEl.className = 'character-list__name';
      nameEl.textContent = character.name;

      const levelEl = document.createElement('div');
      levelEl.className = 'character-list__meta';
      levelEl.textContent = `Lv ${character.level} — HP ${character.health}/${character.maxHealth} — ${character.experience} XP`;

      entry.appendChild(nameEl);
      entry.appendChild(levelEl);

      const enter = () => this.handlers.onCharacterSelected(character);
      entry.addEventListener('click', enter);
      entry.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          enter();
        }
      });

      list.appendChild(entry);
    }
  }

  private async handleCreate(event: Event): Promise<void> {
    event.preventDefault();
    const nameInput = document.getElementById('character-create-name') as HTMLInputElement | null;
    const errorEl = document.getElementById('character-create-error');
    if (!nameInput) {
      return;
    }

    const name = nameInput.value.trim();
    if (!name) {
      if (errorEl) errorEl.textContent = 'Name is required.';
      return;
    }

    try {
      const created = await this.client.createCharacter(this.account.token, name);
      this.handlers.onCharacterSelected(created);
    } catch (error) {
      const message =
        error instanceof AuthApiError ? error.reason : 'Could not create character.';
      if (errorEl) errorEl.textContent = message;
    }
  }
}
