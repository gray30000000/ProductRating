import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';

const LABELS = ['', 'Awful', 'Meh', 'OK', 'Good', 'Love it'];

/** Star rating: editable (two-way `[(value)]`) or read-only display. */
@Component({
  selector: 'app-stars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (readonly()) {
      <span class="stars readonly" [class]="size()" [attr.aria-label]="value() + ' out of 5 stars'">
        @for (n of five; track n) {
          <span class="star" [class.on]="n <= rounded()">★</span>
        }
      </span>
    } @else {
      <span class="stars" [class]="size()" role="radiogroup" aria-label="Rating">
        @for (n of five; track n) {
          <button type="button" class="star" role="radio" [class.on]="n <= value()"
            [attr.aria-checked]="n === value()" [attr.aria-label]="n + ' stars: ' + labels[n]"
            (click)="value.set(n)">★</button>
        }
        <span class="star-label">{{ labels[value()] }}</span>
      </span>
    }
  `,
})
export class Stars {
  value = model(0);
  readonly = input(false);
  size = input<'sm' | 'md' | 'lg'>('md');
  protected five = [1, 2, 3, 4, 5];
  protected labels = LABELS;
  protected rounded = computed(() => Math.round(this.value()));
}
