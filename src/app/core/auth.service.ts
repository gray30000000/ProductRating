import { Injectable, computed, signal } from '@angular/core';
import type { Session } from '@supabase/supabase-js';
import { Profile } from './models';
import { errorMessage, isConfigured, supabase, unwrap } from './supabase';

const RETURN_URL_KEY = 'pr.returnUrl';

@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly session = signal<Session | null>(null);
  readonly user = computed(() => this.session()?.user ?? null);
  readonly profile = signal<Profile | null>(null);
  /** Error from a magic-link redirect, shown on the login page. */
  readonly authError = signal<string | null>(null);
  /** Resolves once the stored session (or the magic-link code in the URL) has been processed. */
  readonly ready: Promise<void>;

  constructor() {
    if (!isConfigured) {
      this.ready = Promise.resolve();
      return;
    }
    const params = new URLSearchParams(location.search);
    const redirectError = params.get('error_description');
    const sb = supabase();
    this.ready = sb.auth
      .getSession()
      .then(({ data, error }) => {
        if (error) this.authError.set(friendlyAuthError(error.message));
        else if (redirectError) this.authError.set(friendlyAuthError(redirectError));
        this.session.set(data.session);
        if (data.session) void this.loadProfile();
      })
      .catch((e) => this.authError.set(friendlyAuthError(errorMessage(e))))
      .finally(() => cleanAuthParamsFromUrl());

    sb.auth.onAuthStateChange((event, session) => {
      this.session.set(session);
      if (!session) this.profile.set(null);
      // Don't call Supabase inside this callback directly (it can deadlock the auth lock).
      if (event === 'SIGNED_IN') setTimeout(() => void this.loadProfile());
    });
  }

  get uid(): string {
    const id = this.user()?.id;
    if (!id) throw new Error('Not signed in');
    return id;
  }

  async loadProfile(): Promise<void> {
    const id = this.user()?.id;
    if (!id) return;
    const row = unwrap(
      await supabase().from('profiles').select('id, display_name').eq('id', id).maybeSingle(),
    );
    this.profile.set(row ?? { id, display_name: '' });
  }

  async sendLoginEmail(email: string): Promise<void> {
    const { error } = await supabase().auth.signInWithOtp({
      email,
      options: { emailRedirectTo: location.origin + location.pathname },
    });
    if (error) throw new Error(friendlyAuthError(error.message));
  }

  async verifyCode(email: string, token: string): Promise<void> {
    const { error } = await supabase().auth.verifyOtp({ email, token, type: 'email' });
    if (error) throw new Error(friendlyAuthError(error.message));
  }

  async signOut(): Promise<void> {
    await supabase().auth.signOut();
  }

  async updateDisplayName(name: string): Promise<void> {
    const display_name = name.trim().slice(0, 40);
    unwrap(await supabase().from('profiles').update({ display_name }).eq('id', this.uid));
    this.profile.update((p) => (p ? { ...p, display_name } : p));
  }

  rememberReturnUrl(url: string): void {
    if (url && url !== '/' && !url.startsWith('/login')) {
      try { localStorage.setItem(RETURN_URL_KEY, url); } catch {}
    }
  }

  takeReturnUrl(): string | null {
    try {
      const url = localStorage.getItem(RETURN_URL_KEY);
      localStorage.removeItem(RETURN_URL_KEY);
      return url;
    } catch {
      return null;
    }
  }
}

function cleanAuthParamsFromUrl(): void {
  const url = new URL(location.href);
  const keys = ['code', 'error', 'error_code', 'error_description'];
  if (!keys.some((k) => url.searchParams.has(k))) return;
  keys.forEach((k) => url.searchParams.delete(k));
  history.replaceState(history.state, '', url.pathname + url.search + url.hash);
}

function friendlyAuthError(message: string): string {
  if (/code verifier|both auth code and code verifier/i.test(message)) {
    return 'That login link was opened in a different browser than the one you requested it from. Open it in the same browser, or type the code from the email instead.';
  }
  if (/expired|invalid/i.test(message) && /otp|token|link/i.test(message)) {
    return 'That login link or code has expired or was already used. Request a new one.';
  }
  if (/rate limit/i.test(message)) {
    return 'Too many login emails were requested. Wait a minute and try again.';
  }
  return message;
}
