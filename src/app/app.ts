import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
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

    @if (updateReady()) {
      <div class="update-banner" role="status">
        <span>A new version is available.</span>
        <button class="btn primary sm" type="button" (click)="reload()">Update</button>
      </div>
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
  private swUpdate = inject(SwUpdate);
  protected updateReady = signal(false);

  constructor() {
    // Back from an emailed login link: continue to the page that asked for login (e.g. an invite link).
    void this.auth.ready.then(() => {
      if (!this.auth.user()) return;
      const url = this.auth.takeReturnUrl();
      if (url) void this.router.navigateByUrl(url, { replaceUrl: true });
    });

    // Installed app: offer to reload when a new version has been deployed.
    if (this.swUpdate.isEnabled) {
      this.swUpdate.versionUpdates.subscribe((e) => {
        if (e.type === 'VERSION_READY') this.updateReady.set(true);
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void this.swUpdate.checkForUpdate().catch(() => undefined);
      });
    }
  }

  protected reload(): void {
    document.location.reload();
  }
}
