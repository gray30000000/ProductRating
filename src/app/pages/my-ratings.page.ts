import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { DataService } from '../core/data.service';
import { RatingWithProduct } from '../core/models';
import { errorMessage } from '../core/supabase';
import { BarcodeScanner } from '../shared/barcode-scanner';
import { Icon } from '../shared/icon';
import { Photo } from '../shared/photo';
import { Stars } from '../shared/stars';

type Sort = 'recent' | 'best' | 'worst' | 'name';

@Component({
  selector: 'app-my-ratings',
  imports: [FormsModule, RouterLink, DatePipe, BarcodeScanner, Icon, Photo, Stars],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-head">
        <h1>My ratings</h1>
        <span class="muted">{{ ratings().length }} rated</span>
      </header>

      <div class="search-bar">
        <label class="search-input">
          <app-icon name="search" [size]="20" />
          <input type="search" placeholder="Search name, brand, barcode or note" [ngModel]="query()"
            (ngModelChange)="query.set($event)" aria-label="Search your ratings" />
        </label>
        <button class="btn primary icon-label" type="button" (click)="scanning.set(true)">
          <app-icon name="scan" [size]="20" /> Scan
        </button>
      </div>

      @if (notFound(); as code) {
        <div class="card notice">
          <p>No ratings for barcode <strong>{{ code }}</strong> yet.</p>
          <div class="row">
            <a class="btn primary" routerLink="/rate" [queryParams]="{ barcode: code }">Rate it now</a>
            <button class="btn ghost" type="button" (click)="notFound.set(null)">Dismiss</button>
          </div>
        </div>
      }

      <div class="chips" role="group" aria-label="Sort">
        @for (s of sorts; track s.id) {
          <button type="button" class="chip" [class.active]="sort() === s.id" (click)="sort.set(s.id)">{{ s.label }}</button>
        }
      </div>

      @if (loading()) {
        <p class="muted center">Loading…</p>
      } @else if (error()) {
        <p class="alert error">{{ error() }}</p>
      } @else if (!ratings().length) {
        <div class="empty">
          <app-icon name="scan" [size]="48" />
          <h2>No ratings yet</h2>
          <p class="muted">Scan a product's barcode to rate it.</p>
          <a class="btn primary" routerLink="/rate">Rate your first product</a>
        </div>
      } @else if (!filtered().length) {
        <p class="muted center">Nothing matches “{{ query() }}”.</p>
      } @else {
        <ul class="list">
          @for (r of filtered(); track r.id) {
            <li>
              <a class="list-item" [routerLink]="['/product', r.product_id]">
                <app-photo class="thumb" [path]="r.photo_path" [fallbackUrl]="r.product.image_url" [alt]="r.product.name" />
                <div class="grow">
                  <div class="title">{{ r.product.name }}</div>
                  @if (r.product.brand) { <div class="muted small">{{ r.product.brand }}</div> }
                  <div class="row tight">
                    <app-stars [value]="r.score" [readonly]="true" size="sm" />
                    <span class="muted small">{{ r.updated_at | date: 'mediumDate' }}</span>
                  </div>
                </div>
                <app-icon name="chevron" [size]="18" class="muted" />
              </a>
            </li>
          }
        </ul>
      }
    </section>

    @if (scanning()) {
      <app-barcode-scanner title="Find a rating" (scanned)="onScanned($event)" (closed)="scanning.set(false)" />
    }
  `,
})
export class MyRatingsPage {
  private data = inject(DataService);
  private router = inject(Router);

  protected ratings = signal<RatingWithProduct[]>([]);
  protected loading = signal(true);
  protected error = signal<string | null>(null);
  protected query = signal('');
  protected sort = signal<Sort>('recent');
  protected scanning = signal(false);
  protected notFound = signal<string | null>(null);
  protected sorts: { id: Sort; label: string }[] = [
    { id: 'recent', label: 'Recent' },
    { id: 'best', label: 'Best' },
    { id: 'worst', label: 'Worst' },
    { id: 'name', label: 'A–Z' },
  ];

  protected filtered = computed(() => {
    const terms = this.query().toLowerCase().split(/\s+/).filter(Boolean);
    const list = this.ratings().filter((r) => {
      if (!terms.length) return true;
      const text = [r.product.name, r.product.brand, r.product.barcode, r.comment].join(' ').toLowerCase();
      return terms.every((t) => text.includes(t));
    });
    switch (this.sort()) {
      case 'best':
        return [...list].sort((a, b) => b.score - a.score || b.updated_at.localeCompare(a.updated_at));
      case 'worst':
        return [...list].sort((a, b) => a.score - b.score || b.updated_at.localeCompare(a.updated_at));
      case 'name':
        return [...list].sort((a, b) => a.product.name.localeCompare(b.product.name));
      default:
        return list;
    }
  });

  constructor() {
    this.data
      .myRatings()
      .then((r) => this.ratings.set(r))
      .catch((e) => this.error.set(errorMessage(e)))
      .finally(() => this.loading.set(false));
  }

  protected async onScanned(code: string): Promise<void> {
    this.scanning.set(false);
    this.notFound.set(null);
    const mine = this.ratings().find((r) => r.product.barcode === code);
    if (mine) {
      void this.router.navigate(['/product', mine.product_id]);
      return;
    }
    try {
      const product = await this.data.findProductByBarcode(code);
      if (product) void this.router.navigate(['/product', product.id]);
      else this.notFound.set(code);
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }
}
