import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { PhotoService } from '../core/photo.service';
import { Icon } from './icon';

/** Shows a private stored photo (by storage path), falling back to a public image URL. */
@Component({
  selector: 'app-photo',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'photo' },
  template: `
    @if (src(); as s) {
      @if (zoomable()) {
        <a [href]="s" target="_blank" rel="noopener"><img [src]="s" [alt]="alt()" loading="lazy" (error)="onError(s)" /></a>
      } @else {
        <img [src]="s" [alt]="alt()" loading="lazy" (error)="onError(s)" />
      }
    } @else {
      <span class="photo-empty"><app-icon name="box" [size]="28" /></span>
    }
  `,
})
export class Photo {
  path = input<string | null | undefined>(null);
  fallbackUrl = input<string | null | undefined>(null);
  alt = input('');
  zoomable = input(false);

  private photos = inject(PhotoService);
  protected src = signal<string | null>(null);

  constructor() {
    effect(() => {
      const path = this.path();
      const fallback = this.fallbackUrl() ?? null;
      if (!path) {
        this.src.set(fallback);
        return;
      }
      this.src.set(null);
      this.photos
        .url(path)
        .then((url) => this.path() === path && this.src.set(url))
        .catch(() => this.path() === path && this.src.set(fallback));
    });
  }

  /** Image failed to load: try the fallback image, then the placeholder. */
  protected onError(failed: string): void {
    const fallback = this.fallbackUrl() ?? null;
    this.src.set(fallback && fallback !== failed ? fallback : null);
  }
}
