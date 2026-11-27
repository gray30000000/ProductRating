import { DatePipe, DecimalPipe } from '@angular/common';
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
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { DataService } from '../core/data.service';
import { GroupWithMembers, Product, RatingWithAuthor } from '../core/models';
import { PhotoService } from '../core/photo.service';
import { errorMessage } from '../core/supabase';
import { ToastService } from '../core/toast.service';
import { Icon } from '../shared/icon';
import { Photo } from '../shared/photo';
import { Stars } from '../shared/stars';

@Component({
  selector: 'app-product',
  imports: [RouterLink, DatePipe, DecimalPipe, Icon, Photo, Stars],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-head">
        <button class="icon-btn" type="button" (click)="back()" aria-label="Back"><app-icon name="back" /></button>
        <h1 class="grow ellipsis">{{ product()?.name ?? 'Product' }}</h1>
      </header>

      @if (loading()) {
        <p class="muted center">Loading…</p>
      } @else if (error()) {
        <p class="alert error">{{ error() }}</p>
      } @else if (product(); as p) {
        <div class="card row">
          <app-photo class="thumb lg" [path]="mine()?.photo_path" [fallbackUrl]="p.image_url" [alt]="p.name" [zoomable]="true" />
          <div class="grow">
            <div class="title">{{ p.name }}</div>
            @if (p.brand) { <div class="muted">{{ p.brand }}</div> }
            @if (p.barcode) { <div class="muted small">Barcode {{ p.barcode }}</div> }
          </div>
        </div>

        @if (ratings().length) {
          <div class="card stat-row">
            <div>
              <div class="big-number">{{ average() | number: '1.1-1' }}</div>
              <app-stars [value]="average()" [readonly]="true" size="sm" />
              <div class="muted small">{{ ratings().length }} {{ ratings().length === 1 ? 'rating' : 'ratings' }}</div>
            </div>
            @if (groupStats().length) {
              <ul class="group-stats">
                @for (g of groupStats(); track g.id) {
                  <li>
                    <a [routerLink]="['/groups', g.id]">{{ g.name }}</a>
                    <span><strong>{{ g.avg | number: '1.1-1' }}</strong> ★ <span class="muted">({{ g.count }})</span></span>
                  </li>
                }
              </ul>
            }
          </div>
        }

        <h2 class="section-title">Your rating</h2>
        @if (mine(); as r) {
          <div class="card stack">
            <div class="row">
              <app-stars [value]="r.score" [readonly]="true" />
              <span class="muted small grow">{{ r.updated_at | date: 'medium' }}</span>
            </div>
            @if (r.comment) { <p class="comment">{{ r.comment }}</p> }
            @if (r.photo_path) { <app-photo class="photo-preview" [path]="r.photo_path" alt="Your photo" [zoomable]="true" /> }
            <div class="row">
              <a class="btn icon-label" routerLink="/rate" [queryParams]="{ productId: p.id }">
                <app-icon name="edit" [size]="18" /> Edit
              </a>
              <button class="btn ghost danger icon-label" type="button" (click)="deleteMine()">
                <app-icon name="trash" [size]="18" /> Delete
              </button>
            </div>
          </div>
        } @else {
          <div class="card">
            <p class="muted">You haven't rated this yet.</p>
            <a class="btn primary" routerLink="/rate" [queryParams]="{ productId: p.id }">Rate it</a>
          </div>
        }

        <h2 class="section-title">Friends</h2>
        @if (others().length) {
          <ul class="list">
            @for (r of others(); track r.id) {
              <li class="card stack">
                <div class="row">
                  <span class="avatar">{{ initial(r.author?.display_name) }}</span>
                  <div class="grow">
                    <div class="title">{{ r.author?.display_name || 'Someone' }}</div>
                    <span class="muted small">{{ r.updated_at | date: 'mediumDate' }}</span>
                  </div>
                  <app-stars [value]="r.score" [readonly]="true" size="sm" />
                </div>
                @if (r.comment) { <p class="comment">{{ r.comment }}</p> }
                @if (r.photo_path) { <app-photo class="photo-preview" [path]="r.photo_path" alt="Their photo" [zoomable]="true" /> }
              </li>
            }
          </ul>
        } @else if (!groups().length) {
          <div class="card">
            <p class="muted">Join or create a group to see what your friends think.</p>
            <a class="btn" routerLink="/groups">Go to groups</a>
          </div>
        } @else {
          <p class="muted">None of your friends have rated this yet.</p>
        }
      }
    </section>
  `,
})
export class ProductPage {
  id = input.required<string>();

  private data = inject(DataService);
  private photos = inject(PhotoService);
  private auth = inject(AuthService);
  private router = inject(Router);
  private toast = inject(ToastService);

  protected product = signal<Product | null>(null);
  protected ratings = signal<RatingWithAuthor[]>([]);
  protected groups = signal<GroupWithMembers[]>([]);
  protected loading = signal(true);
  protected error = signal<string | null>(null);

  protected mine = computed(() => this.ratings().find((r) => r.user_id === this.auth.user()?.id) ?? null);
  protected others = computed(() => this.ratings().filter((r) => r.user_id !== this.auth.user()?.id));
  protected average = computed(() => avg(this.ratings().map((r) => r.score)));
  protected groupStats = computed(() =>
    this.groups()
      .map((g) => {
        const members = new Set(g.group_members.map((m) => m.user_id));
        const scores = this.ratings().filter((r) => members.has(r.user_id)).map((r) => r.score);
        return { id: g.id, name: g.name, count: scores.length, avg: avg(scores) };
      })
      .filter((g) => g.count > 0),
  );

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
      const [product, ratings, groups] = await Promise.all([
        this.data.getProduct(id),
        this.data.productRatings(id),
        this.data.myGroups(),
      ]);
      if (!product) throw new Error('Product not found.');
      this.product.set(product);
      this.ratings.set(ratings);
      this.groups.set(groups);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected async deleteMine(): Promise<void> {
    const r = this.mine();
    if (!r || !confirm('Delete your rating of this product?')) return;
    try {
      await this.data.deleteRating(r.id);
      if (r.photo_path) void this.photos.remove(r.photo_path).catch(() => undefined);
      this.ratings.update((list) => list.filter((x) => x.id !== r.id));
      this.toast.show('Rating deleted');
    } catch (e) {
      this.toast.error(errorMessage(e));
    }
  }

  protected back(): void {
    if (history.length > 1) history.back();
    else void this.router.navigate(['/']);
  }

  protected initial(name: string | null | undefined): string {
    return (name?.trim()[0] ?? '?').toUpperCase();
  }
}

function avg(nums: number[]): number {
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
}
