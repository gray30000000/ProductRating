import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { isConfigured } from './supabase';

export const authGuard: CanActivateFn = async (_route, state) => {
  const router = inject(Router);
  if (!isConfigured) return router.parseUrl('/setup');
  const auth = inject(AuthService);
  await auth.ready;
  if (auth.user()) return true;
  auth.rememberReturnUrl(state.url);
  return router.parseUrl('/login');
};

export const guestGuard: CanActivateFn = async () => {
  const router = inject(Router);
  if (!isConfigured) return router.parseUrl('/setup');
  const auth = inject(AuthService);
  await auth.ready;
  return auth.user() ? router.parseUrl('/') : true;
};
