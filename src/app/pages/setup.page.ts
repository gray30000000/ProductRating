import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-setup',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <h1>Almost there</h1>
      <p>This app stores ratings, photos and groups in a free Supabase project, and it
        isn't connected to one yet.</p>
      <ol class="steps">
        <li>Create a free project at <a href="https://supabase.com" target="_blank" rel="noopener">supabase.com</a>.</li>
        <li>In the project's <strong>SQL Editor</strong>, run the contents of <code>supabase/schema.sql</code>.</li>
        <li>Under <strong>Authentication → URL Configuration</strong>, add this site's address to the redirect URLs.</li>
        <li>Copy the project URL and publishable (anon) key into <code>src/environments/environment.ts</code>,
          or set them as the <code>SUPABASE_URL</code> and <code>SUPABASE_KEY</code> repository variables for the
          GitHub Pages build.</li>
      </ol>
      <p class="muted small">The README has the full walkthrough.</p>
    </section>
  `,
})
export class SetupPage {}
