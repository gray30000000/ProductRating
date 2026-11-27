import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { lookupOpenFoodFacts, normalizeBarcode } from '../core/barcode';
import { DataService } from '../core/data.service';
import { Product, Rating } from '../core/models';
import { PhotoService } from '../core/photo.service';
import { errorMessage } from '../core/supabase';
import { ToastService } from '../core/toast.service';
import { BarcodeScanner } from '../shared/barcode-scanner';
import { Icon } from '../shared/icon';
import { Photo } from '../shared/photo';
import { Stars } from '../shared/stars';

type Step = 'scan' | 'loading' | 'details';

@Component({
  selector: 'app-rate',
  imports: [FormsModule, BarcodeScanner, Icon, Photo, Stars],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (step() === 'scan') {
      <app-barcode-scanner title="Scan the product" [allowSkip]="true"
        (scanned)="loadByBarcode($event)" (skipped)="startWithoutBarcode()" (closed)="closeScanner()" />
    }

    <section class="page">
      <header class="page-head">
        <button class="icon-btn" type="button" (click)="back()" aria-label="Back"><app-icon name="back" /></button>
        <h1>{{ existing() ? 'Update rating' : 'Rate a product' }}</h1>
      </header>

      @if (step() === 'loading') {
        <p class="muted center">Looking up the product…</p>
      }

      @if (step() === 'details') {
        <form class="stack" (ngSubmit)="save()">
          <div class="card stack">
            <div class="row">
              <app-photo class="thumb lg" [fallbackUrl]="product()?.image_url ?? externalImage()" [alt]="name" />
              <div class="grow">
                @if (barcode()) {
                  <div class="muted small">Barcode {{ barcode() }}</div>
                } @else {
                  <div class="muted small">No barcode</div>
                }
                @if (note()) { <div class="small">{{ note() }}</div> }
                <button class="link small" type="button" (click)="step.set('scan')">Scan a different product</button>
              </div>
            </div>
            @if (canEditProduct()) {
              <label class="field">
                <span>Product name</span>
                <input class="input" name="name" [(ngModel)]="name" required maxlength="120"
                  placeholder="e.g. Sea Salt Crisps" />
              </label>
              <label class="field">
                <span>Brand <span class="muted">(optional)</span></span>
                <input class="input" name="brand" [(ngModel)]="brand" maxlength="80" />
              </label>
            } @else {
              <div>
                <div class="title">{{ product()?.name }}</div>
                @if (product()?.brand) { <div class="muted">{{ product()?.brand }}</div> }
              </div>
            }
          </div>

          <div class="card stack">
            <span class="label">Your rating</span>
            <app-stars [(value)]="score" size="lg" />
            <label class="field">
              <span>Notes <span class="muted">(optional)</span></span>
              <textarea class="input" name="comment" rows="3" maxlength="1000" [(ngModel)]="comment"
                placeholder="What did you think?"></textarea>
            </label>
          </div>

          <div class="card stack">
            <span class="label">Photo</span>
            @if (photoPreview(); as src) {
              <img class="photo-preview" [src]="src" alt="New photo" />
            } @else if (keptPhotoPath()) {
              <app-photo class="photo-preview" [path]="keptPhotoPath()" alt="Your photo" />
            }
            <div class="row wrap">
              <label class="btn icon-label">
                <app-icon name="camera" [size]="20" /> {{ hasPhoto() ? 'Retake' : 'Take photo' }}
                <input type="file" accept="image/*" capture="environment" hidden (change)="onFile($event)" />
              </label>
              <label class="btn ghost icon-label">
                <app-icon name="image" [size]="20" /> Choose
                <input type="file" accept="image/*" hidden (change)="onFile($event)" />
              </label>
              @if (hasPhoto()) {
                <button class="btn ghost danger" type="button" (click)="clearPhoto()">Remove</button>
              }
            </div>
          </div>

          @if (error()) { <p class="alert error">{{ error() }}</p> }

          <button class="btn primary block lg" type="submit" [disabled]="saving() || !canSave()">
            {{ saving() ? 'Saving…' : existing() ? 'Save changes' : 'Save rating' }}
          </button>
        </form>
      }
    </section>
  `,
})
export class RatePage implements OnDestroy {
  /** Query params (bound by the router). */
  barcodeParam = input<string | undefined>(undefined, { alias: 'barcode' });
  productId = input<string | undefined>();

  private data = inject(DataService);
  private photos = inject(PhotoService);
  private auth = inject(AuthService);
  private router = inject(Router);
  private toast = inject(ToastService);

  protected step = signal<Step>('loading');
  protected barcode = signal<string | null>(null);
  protected product = signal<Product | null>(null);
  protected existing = signal<Rating | null>(null);
  protected externalImage = signal<string | null>(null);
  protected note = signal<string | null>(null);
  protected name = '';
  protected brand = '';
  protected score = signal(0);
  protected comment = '';
  protected photoBlob = signal<Blob | null>(null);
  protected photoPreview = signal<string | null>(null);
  protected keptPhotoPath = signal<string | null>(null);
  protected saving = signal(false);
  protected error = signal<string | null>(null);

  protected canEditProduct = computed(() => {
    const p = this.product();
    return !p || p.created_by === this.auth.user()?.id;
  });
  protected hasPhoto = computed(() => !!this.photoPreview() || !!this.keptPhotoPath());
  protected canSave = computed(() => this.score() > 0);

  constructor() {
    effect(() => {
      const productId = this.productId();
      const barcode = this.barcodeParam();
      untracked(() => {
        if (productId) void this.loadByProductId(productId);
        else if (barcode) void this.loadByBarcode(barcode);
        else this.step.set('scan');
      });
    });
  }

  ngOnDestroy(): void {
    this.revokePreview();
  }

  protected back(): void {
    if (history.length > 1) history.back();
    else void this.router.navigate(['/']);
  }

  protected closeScanner(): void {
    // Opened from "Scan a different product": go back to the form, otherwise leave the page.
    if (this.product() || this.barcode() || this.note()) this.step.set('details');
    else this.back();
  }

  protected async loadByBarcode(raw: string): Promise<void> {
    const code = normalizeBarcode(raw);
    this.reset();
    this.barcode.set(code);
    this.step.set('loading');
    try {
      const product = await this.data.findProductByBarcode(code);
      if (product) {
        await this.useProduct(product);
      } else {
        const info = await lookupOpenFoodFacts(code);
        if (info) {
          this.name = info.name;
          this.brand = info.brand;
          this.externalImage.set(info.imageUrl);
          this.note.set('Details filled in from Open Food Facts — fix them if they’re off.');
        } else {
          this.note.set('New product — give it a name.');
        }
      }
    } catch (e) {
      this.error.set(errorMessage(e));
    }
    this.step.set('details');
  }

  protected startWithoutBarcode(): void {
    this.reset();
    this.note.set('New product — give it a name.');
    this.step.set('details');
  }

  private async loadByProductId(id: string): Promise<void> {
    this.reset();
    this.step.set('loading');
    try {
      const product = await this.data.getProduct(id);
      if (!product) throw new Error('That product no longer exists.');
      this.barcode.set(product.barcode);
      await this.useProduct(product);
    } catch (e) {
      this.error.set(errorMessage(e));
    }
    this.step.set('details');
  }

  private async useProduct(product: Product): Promise<void> {
    this.product.set(product);
    this.name = product.name;
    this.brand = product.brand ?? '';
    const mine = await this.data.myRatingFor(product.id);
    this.existing.set(mine);
    if (mine) {
      this.score.set(mine.score);
      this.comment = mine.comment ?? '';
      this.keptPhotoPath.set(mine.photo_path);
      this.note.set('You rated this before — update it below.');
    }
  }

  protected async onFile(event: Event): Promise<void> {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    inputEl.value = '';
    if (!file) return;
    try {
      const blob = await this.photos.compress(file);
      this.revokePreview();
      this.photoBlob.set(blob);
      this.photoPreview.set(URL.createObjectURL(blob));
      this.keptPhotoPath.set(null);
    } catch (e) {
      this.toast.error(errorMessage(e));
    }
  }

  protected clearPhoto(): void {
    this.revokePreview();
    this.photoBlob.set(null);
    this.photoPreview.set(null);
    this.keptPhotoPath.set(null);
  }

  protected async save(): Promise<void> {
    const name = this.name.trim();
    if (!this.canSave()) return;
    if (this.canEditProduct() && !name) {
      this.error.set('Give the product a name.');
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    let uploaded: string | null = null;
    try {
      let product = this.product();
      const brand = this.brand.trim() || null;
      if (!product) {
        product = await this.data.createProduct({
          barcode: this.barcode(),
          name,
          brand,
          image_url: this.externalImage(),
        });
      } else if (this.canEditProduct() && (name !== product.name || brand !== product.brand)) {
        product = await this.data.updateProduct(product.id, { name, brand });
      }

      const blob = this.photoBlob();
      if (blob) uploaded = await this.photos.upload(blob);
      const photoPath = uploaded ?? this.keptPhotoPath();

      await this.data.saveRating({
        product_id: product.id,
        score: this.score(),
        comment: this.comment.trim() || null,
        photo_path: photoPath,
      });

      const oldPath = this.existing()?.photo_path;
      if (oldPath && oldPath !== photoPath) void this.photos.remove(oldPath).catch(() => undefined);

      this.toast.show(this.existing() ? 'Rating updated' : 'Rating saved');
      void this.router.navigate(['/product', product.id], { replaceUrl: true });
    } catch (e) {
      if (uploaded) void this.photos.remove(uploaded).catch(() => undefined);
      this.error.set(errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  private reset(): void {
    this.clearPhoto();
    this.barcode.set(null);
    this.product.set(null);
    this.existing.set(null);
    this.externalImage.set(null);
    this.note.set(null);
    this.error.set(null);
    this.name = '';
    this.brand = '';
    this.comment = '';
    this.score.set(0);
  }

  private revokePreview(): void {
    const url = this.photoPreview();
    if (url) URL.revokeObjectURL(url);
  }
}
