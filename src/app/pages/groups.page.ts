import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { DataService } from '../core/data.service';
import { GroupWithMembers } from '../core/models';
import { errorMessage } from '../core/supabase';
import { Icon } from '../shared/icon';

@Component({
  selector: 'app-groups',
  imports: [FormsModule, RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-head"><h1>Groups</h1></header>
      <p class="muted">Everyone in a group sees each other's ratings, and the app pools them into group averages.</p>

      @if (error()) { <p class="alert error">{{ error() }}</p> }

      @if (loading()) {
        <p class="muted center">Loading…</p>
      } @else if (groups().length) {
        <ul class="list">
          @for (g of groups(); track g.id) {
            <li>
              <a class="list-item" [routerLink]="['/groups', g.id]">
                <span class="avatar group"><app-icon name="users" [size]="20" /></span>
                <div class="grow">
                  <div class="title">{{ g.name }}</div>
                  <div class="muted small">{{ g.group_members.length }} {{ g.group_members.length === 1 ? 'member' : 'members' }}</div>
                </div>
                <app-icon name="chevron" [size]="18" class="muted" />
              </a>
            </li>
          }
        </ul>
      } @else {
        <div class="empty">
          <app-icon name="users" [size]="48" />
          <h2>No groups yet</h2>
          <p class="muted">Create one and share the invite code, or join a friend's group.</p>
        </div>
      }

      <div class="two-col">
        <form class="card stack" (ngSubmit)="join()">
          <h2 class="card-title">Join a group</h2>
          <input class="input code-input" name="code" [(ngModel)]="code" placeholder="Invite code"
            autocomplete="off" autocapitalize="characters" maxlength="12" />
          <button class="btn primary" type="submit" [disabled]="busy() || code.trim().length < 4">Join</button>
        </form>
        <form class="card stack" (ngSubmit)="create()">
          <h2 class="card-title">Create a group</h2>
          <input class="input" name="name" [(ngModel)]="name" placeholder="e.g. Snack Squad" maxlength="60" />
          <button class="btn" type="submit" [disabled]="busy() || !name.trim()">Create</button>
        </form>
      </div>
    </section>
  `,
})
export class GroupsPage {
  private data = inject(DataService);
  private router = inject(Router);

  protected groups = signal<GroupWithMembers[]>([]);
  protected loading = signal(true);
  protected busy = signal(false);
  protected error = signal<string | null>(null);
  protected code = '';
  protected name = '';

  constructor() {
    this.data
      .myGroups()
      .then((g) => this.groups.set(g))
      .catch((e) => this.error.set(errorMessage(e)))
      .finally(() => this.loading.set(false));
  }

  protected async join(): Promise<void> {
    await this.run(() => this.data.joinGroup(this.code));
  }

  protected async create(): Promise<void> {
    await this.run(() => this.data.createGroup(this.name.trim()));
  }

  private async run(action: () => Promise<{ id: string }>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const g = await action();
      void this.router.navigate(['/groups', g.id]);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
