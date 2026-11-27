import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth.service';
import { ToastService } from './core/toast.service';
import { Icon } from './shared/icon';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="content" [class.with-tabs]="auth.user()">
      <router-outlet />
    </main>

    @if (auth.user()) {
      <nav class="tabbar" aria-label="Main">
        <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">
          <app-icon name="star" /><span>Ratings</span>
        </a>
        <a routerLink="/rate" class="tab-primary" aria-label="Rate a product">
          <span class="fab"><app-icon name="plus" [size]="28" /></span><span>Rate</span>
        </a>
        <a routerLink="/groups" routerLinkActive="active"><app-icon name="users" /><span>Groups</span></a>
        <a routerLink="/account" routerLinkActive="active"><app-icon name="user" /><span>Me</span></a>
      </nav>
    }

    @if (toast.message(); as m) {
      <div class="toast" [class.error]="m.error" role="status" aria-live="polite">{{ m.text }}</div>
    }
  `,
})
export class App {
  protected auth = inject(AuthService);
  protected toast = inject(ToastService);
  private router = inject(Router);

  constructor() {
    // Back from an emailed login link: continue to the page that asked for login (e.g. an invite link).
    void this.auth.ready.then(() => {
      if (!this.auth.user()) return;
      const url = this.auth.takeReturnUrl();
      if (url) void this.router.navigateByUrl(url, { replaceUrl: true });
    });
  }
}
