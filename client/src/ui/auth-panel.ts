import type { AccountInfo } from '../networking/contracts';
import { AuthApiError, type AuthClient } from '../networking/auth-client';

export type AuthMode = 'login' | 'register';

export interface AuthPanelHandlers {
  onAuthenticated(account: AccountInfo): void;
}

export class AuthPanel {
  private mode: AuthMode = 'login';

  constructor(
    private readonly root: HTMLElement,
    private readonly client: AuthClient,
    private readonly handlers: AuthPanelHandlers,
  ) {}

  public mount(): void {
    const tabLogin = this.require<HTMLButtonElement>('auth-tab-login');
    const tabRegister = this.require<HTMLButtonElement>('auth-tab-register');
    const form = this.require<HTMLFormElement>('auth-form');
    const submit = this.require<HTMLButtonElement>('auth-submit');
    const emailInput = this.require<HTMLInputElement>('auth-email');
    const passwordInput = this.require<HTMLInputElement>('auth-password');
    const displayNameInput = this.require<HTMLInputElement>('auth-display-name');

    tabLogin.addEventListener('click', () => this.setMode('login'));
    tabRegister.addEventListener('click', () => this.setMode('register'));

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      this.clearError();
      submit.disabled = true;

      try {
        const email = emailInput.value.trim();
        const password = passwordInput.value;
        const displayName = displayNameInput.value.trim();

        const account =
          this.mode === 'login'
            ? await this.client.login(email, password)
            : await this.client.register(email, password, displayName);

        this.handlers.onAuthenticated(account);
      } catch (error) {
        this.showError(this.describeError(error));
      } finally {
        submit.disabled = false;
      }
    });

    this.setMode(this.mode);
  }

  public show(): void {
    this.root.style.display = 'flex';
  }

  public hide(): void {
    this.root.style.display = 'none';
  }

  private setMode(mode: AuthMode): void {
    this.mode = mode;
    const tabLogin = this.require<HTMLButtonElement>('auth-tab-login');
    const tabRegister = this.require<HTMLButtonElement>('auth-tab-register');
    const submit = this.require<HTMLButtonElement>('auth-submit');
    const displayNameField = this.require<HTMLLabelElement>(
      'auth-display-name',
    ).parentElement as HTMLLabelElement;
    const displayNameInput = this.require<HTMLInputElement>('auth-display-name');

    tabLogin.classList.toggle('auth-panel__tab--active', mode === 'login');
    tabRegister.classList.toggle('auth-panel__tab--active', mode === 'register');
    submit.textContent = mode === 'login' ? 'Login' : 'Register';
    displayNameField.style.display = mode === 'register' ? '' : 'none';
    if (mode === 'login') {
      displayNameInput.value = '';
    }
  }

  private describeError(error: unknown): string {
    if (error instanceof AuthApiError) {
      return error.reason;
    }
    if (error instanceof Error) {
      return error.message;
    }
    return 'Authentication failed.';
  }

  private showError(message: string): void {
    const errorEl = this.require<HTMLDivElement>('auth-error');
    errorEl.textContent = message;
  }

  private clearError(): void {
    this.require<HTMLDivElement>('auth-error').textContent = '';
  }

  private require<T extends HTMLElement>(id: string): T {
    const element = document.getElementById(id) as T | null;
    if (!element) {
      throw new Error(`Missing #${id} in DOM.`);
    }
    return element;
  }
}
