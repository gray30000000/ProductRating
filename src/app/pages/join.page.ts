import { ChangeDetectionStrategy, Component, inject, input, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DataService } from '../core/data.service';
import { errorMessage } from '../core/supabase';

/** Opened from an invite link: #/join/CODE */
@Component({
  selector: 'app-join',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page center">
      @if (error()) {
        <p class="alert error">{{ error() }}</p>
        <a class="btn" routerLink="/groups">Go to groups</a>
      } @else {
        <p class="muted">Joining group…</p>
      }
    </section>
  `,
})
export class JoinPage implements OnInit {
  code = input.required<string>();
  private data = inject(DataService);
  private router = inject(Router);
  protected error = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    try {
      const g = await this.data.joinGroup(this.code());
      void this.router.navigate(['/groups', g.id], { replaceUrl: true });
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }
}
