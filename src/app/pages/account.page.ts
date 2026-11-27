import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { errorMessage } from '../core/supabase';
import { ToastService } from '../core/toast.service';

@Component({
  selector: 'app-account',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-head"><h1>Me</h1></header>

      <form class="card stack" (ngSubmit)="saveName()">
        <label class="field">
          <span>Display name <span class="muted">(what friends see)</span></span>
          <input class="input" name="displayName" [ngModel]="displayName()" (ngModelChange)="displayName.set($event)" maxlength="40" />
        </label>
        <button class="btn primary" type="submit" [disabled]="busy() || !displayName().trim()">Save</button>
      </form>

      <div class="card stack">
        <div>
          <div class="muted small">Signed in as</div>
          <div>{{ auth.user()?.email }}</div>
        </div>
        <button class="btn ghost danger" type="button" (click)="signOut()">Sign out</button>
      </div>

      <p class="muted small">
        Your ratings and photos are only visible to you and to people in groups you're in.
        Product names and barcodes are shared with all users so everyone's ratings line up.
      </p>
    </section>
  `,
})
export class AccountPage {
  protected auth = inject(AuthService);
  private router = inject(Router);
  private toast = inject(ToastService);
  protected displayName = signal('');
  protected busy = signal(false);

  constructor() {
    effect(() => {
      const p = this.auth.profile();
      if (p) this.displayName.set(p.display_name);
    });
  }

  protected async saveName(): Promise<void> {
    this.busy.set(true);
    try {
      await this.auth.updateDisplayName(this.displayName());
      this.toast.show('Name saved');
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected async signOut(): Promise<void> {
    await this.auth.signOut();
    void this.router.navigate(['/login']);
  }
}
