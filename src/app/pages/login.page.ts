import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { errorMessage } from '../core/supabase';
import { Icon } from '../shared/icon';

@Component({
  selector: 'app-login',
  imports: [FormsModule, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="login">
      <div class="brand-mark"><app-icon name="star" [size]="40" [filled]="true" /></div>
      <h1>Product Rating</h1>
      <p class="muted">Scan it, snap it, rate it — and see what your friends think.</p>

      @if (error()) {
        <p class="alert error">{{ error() }}</p>
      }

      @if (!sentTo()) {
        <form class="card stack" (ngSubmit)="send()">
          <label class="field">
            <span>Email</span>
            <input class="input" type="email" name="email" [(ngModel)]="email" required
              autocomplete="email" placeholder="you@example.com" />
          </label>
          <button class="btn primary block" type="submit" [disabled]="busy() || !email.includes('@')">
            {{ busy() ? 'Sending…' : 'Email me a login link' }}
          </button>
          <p class="small muted">No password needed. New here? This creates your account.</p>
        </form>
      } @else {
        <form class="card stack" (ngSubmit)="verify()">
          <p>We sent a login link to <strong>{{ sentTo() }}</strong>. Open it on this device,
            or type the code from the email:</p>
          <label class="field">
            <span>Code</span>
            <input class="input code-input" name="code" [(ngModel)]="code" inputmode="numeric"
              autocomplete="one-time-code" placeholder="123456" maxlength="10" />
          </label>
          <button class="btn primary block" type="submit" [disabled]="busy() || code.trim().length < 6">
            {{ busy() ? 'Checking…' : 'Sign in with code' }}
          </button>
          <button class="btn ghost block" type="button" (click)="sentTo.set(null)">Use a different email</button>
        </form>
      }
    </section>
  `,
})
export class LoginPage {
  private auth = inject(AuthService);
  private router = inject(Router);

  protected email = '';
  protected code = '';
  protected sentTo = signal<string | null>(null);
  protected busy = signal(false);
  protected error = signal<string | null>(this.auth.authError());

  constructor() {
    // Signed in (by code, or by the link opened in another tab): leave the login page.
    effect(() => {
      if (this.auth.user()) void this.router.navigateByUrl(this.auth.takeReturnUrl() ?? '/', { replaceUrl: true });
    });
  }

  protected async send(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const email = this.email.trim().toLowerCase();
      await this.auth.sendLoginEmail(email);
      this.sentTo.set(email);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected async verify(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.auth.verifyCode(this.sentTo()!, this.code.replace(/\D/g, ''));
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
