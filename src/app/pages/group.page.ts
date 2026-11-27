import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { DataService } from '../core/data.service';
import { GroupDetail, Product, RatingFull } from '../core/models';
import { errorMessage } from '../core/supabase';
import { ToastService } from '../core/toast.service';
import { Icon } from '../shared/icon';
import { Photo } from '../shared/photo';
import { Stars } from '../shared/stars';

interface ProductStat {
  product: Product;
  avg: number;
  count: number;
  photoPath: string | null;
  myScore: number | null;
  latest: string;
}

type Tab = 'top' | 'recent' | 'members';

@Component({
  selector: 'app-group',
  imports: [FormsModule, RouterLink, DecimalPipe, Icon, Photo, Stars],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-head">
        <a class="icon-btn" routerLink="/groups" aria-label="Back to groups"><app-icon name="back" /></a>
        <h1 class="grow ellipsis">{{ group()?.name ?? 'Group' }}</h1>
      </header>

      @if (loading()) {
        <p class="muted center">Loading…</p>
      } @else if (error()) {
        <p class="alert error">{{ error() }}</p>
      } @else if (group(); as g) {
        <div class="card invite">
          <div>
            <div class="muted small">Invite code</div>
            <div class="invite-code">{{ g.invite_code }}</div>
          </div>
          <button class="btn primary icon-label" type="button" (click)="share(g.invite_code)">
            <app-icon name="share" [size]="18" /> Invite
          </button>
        </div>

        <div class="chips" role="tablist">
          <button type="button" class="chip" role="tab" [class.active]="tab() === 'top'" (click)="tab.set('top')">Top rated</button>
          <button type="button" class="chip" role="tab" [class.active]="tab() === 'recent'" (click)="tab.set('recent')">Recent</button>
          <button type="button" class="chip" role="tab" [class.active]="tab() === 'members'" (click)="tab.set('members')">
            Members ({{ g.group_members.length }})
          </button>
        </div>

        @if (tab() !== 'members') {
          @if (!stats().length) {
            <p class="muted center">No ratings in this group yet.</p>
          }
          <ul class="list">
            @for (s of tab() === 'top' ? stats() : recent(); track s.product.id) {
              <li>
                <a class="list-item" [routerLink]="['/product', s.product.id]">
                  <app-photo class="thumb" [path]="s.photoPath" [fallbackUrl]="s.product.image_url" [alt]="s.product.name" />
                  <div class="grow">
                    <div class="title">{{ s.product.name }}</div>
                    @if (s.product.brand) { <div class="muted small">{{ s.product.brand }}</div> }
                    <div class="row tight">
                      <app-stars [value]="s.avg" [readonly]="true" size="sm" />
                      <span class="small"><strong>{{ s.avg | number: '1.1-1' }}</strong>
                        <span class="muted"> · {{ s.count }} {{ s.count === 1 ? 'rating' : 'ratings' }}</span></span>
                    </div>
                    @if (s.myScore === null) { <div class="small accent">Not rated by you</div> }
                  </div>
                </a>
              </li>
            }
          </ul>
        } @else {
          <ul class="list">
            @for (m of g.group_members; track m.user_id) {
              <li class="list-item">
                <span class="avatar">{{ initial(m.profile?.display_name) }}</span>
                <div class="grow">
                  <div class="title">{{ m.profile?.display_name || 'Someone' }}
                    @if (m.user_id === g.created_by) { <span class="badge">owner</span> }
                    @if (m.user_id === me()) { <span class="badge">you</span> }
                  </div>
                  <div class="muted small">{{ ratingCount(m.user_id) }} {{ ratingCount(m.user_id) === 1 ? 'rating' : 'ratings' }}</div>
                </div>
                @if (isOwner() && m.user_id !== me()) {
                  <button class="btn ghost danger sm" type="button" (click)="remove(m.user_id, m.profile?.display_name)">Remove</button>
                }
              </li>
            }
          </ul>

          <div class="card stack">
            @if (isOwner()) {
              <form class="row" (ngSubmit)="rename()">
                <input class="input grow" name="newName" [(ngModel)]="newName" maxlength="60" aria-label="Group name" />
                <button class="btn" type="submit" [disabled]="!newName.trim() || newName.trim() === g.name">Rename</button>
              </form>
              <button class="btn ghost" type="button" (click)="resetCode()">Make a new invite code</button>
              <button class="btn ghost danger" type="button" (click)="deleteGroup()">Delete group</button>
            } @else {
              <button class="btn ghost danger" type="button" (click)="leave()">Leave group</button>
            }
          </div>
        }
      }
    </section>
  `,
})
export class GroupPage {
  id = input.required<string>();

  private data = inject(DataService);
  private auth = inject(AuthService);
  private router = inject(Router);
  private toast = inject(ToastService);

  protected group = signal<GroupDetail | null>(null);
  protected ratings = signal<RatingFull[]>([]);
  protected loading = signal(true);
  protected error = signal<string | null>(null);
  protected tab = signal<Tab>('top');
  protected newName = '';

  protected me = computed(() => this.auth.user()?.id);
  protected isOwner = computed(() => this.group()?.created_by === this.me());

  protected stats = computed<ProductStat[]>(() => {
    const byProduct = new Map<string, RatingFull[]>();
    for (const r of this.ratings()) {
      const list = byProduct.get(r.product_id) ?? [];
      list.push(r);
      byProduct.set(r.product_id, list);
    }
    const me = this.me();
    return [...byProduct.values()]
      .map((list) => ({
        product: list[0].product,
        count: list.length,
        avg: list.reduce((a, r) => a + r.score, 0) / list.length,
        photoPath: list.find((r) => r.photo_path)?.photo_path ?? null,
        myScore: list.find((r) => r.user_id === me)?.score ?? null,
        latest: list.reduce((a, r) => (r.updated_at > a ? r.updated_at : a), ''),
      }))
      .sort((a, b) => b.avg - a.avg || b.count - a.count);
  });
  protected recent = computed(() => [...this.stats()].sort((a, b) => b.latest.localeCompare(a.latest)));

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  private async load(id: string): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const group = await this.data.getGroup(id);
      if (!group) throw new Error('Group not found, or you are not a member.');
      this.group.set(group);
      this.newName = group.name;
      this.ratings.set(await this.data.ratingsByUsers(group.group_members.map((m) => m.user_id)));
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected ratingCount(userId: string): number {
    return this.ratings().filter((r) => r.user_id === userId).length;
  }

  protected initial(name: string | null | undefined): string {
    return (name?.trim()[0] ?? '?').toUpperCase();
  }

  protected async share(code: string): Promise<void> {
    const url = `${location.origin}${location.pathname}#/join/${code}`;
    const text = `Join my group "${this.group()?.name}" on Product Rating`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Product Rating', text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text}: ${url}`);
      this.toast.show('Invite link copied');
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') this.toast.show(`Invite code: ${code}`);
    }
  }

  protected async rename(): Promise<void> {
    await this.act(async (g) => {
      await this.data.renameGroup(g.id, this.newName);
      this.group.set({ ...g, name: this.newName.trim() });
      this.toast.show('Group renamed');
    });
  }

  protected async resetCode(): Promise<void> {
    if (!confirm('Make a new invite code? The old code and links will stop working.')) return;
    await this.act(async (g) => {
      const code = await this.data.resetInviteCode(g.id);
      this.group.set({ ...g, invite_code: code });
    });
  }

  protected async remove(userId: string, name?: string | null): Promise<void> {
    if (!confirm(`Remove ${name || 'this member'} from the group?`)) return;
    await this.act(async (g) => {
      await this.data.removeMember(g.id, userId);
      this.group.set({ ...g, group_members: g.group_members.filter((m) => m.user_id !== userId) });
      this.ratings.update((list) => list.filter((r) => r.user_id !== userId));
    });
  }

  protected async leave(): Promise<void> {
    if (!confirm('Leave this group? You will stop seeing its ratings, and they stop seeing yours.')) return;
    await this.act(async (g) => {
      await this.data.removeMember(g.id, this.auth.uid);
      void this.router.navigate(['/groups']);
    });
  }

  protected async deleteGroup(): Promise<void> {
    if (!confirm('Delete this group for everyone? Ratings are kept, but members stop sharing them through this group.')) return;
    await this.act(async (g) => {
      await this.data.deleteGroup(g.id);
      void this.router.navigate(['/groups']);
    });
  }

  private async act(fn: (g: GroupDetail) => Promise<void>): Promise<void> {
    const g = this.group();
    if (!g) return;
    try {
      await fn(g);
    } catch (e) {
      this.toast.error(errorMessage(e));
    }
  }
}
