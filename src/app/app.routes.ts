import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/guards';

export const routes: Routes = [
  { path: 'setup', loadComponent: () => import('./pages/setup.page').then((m) => m.SetupPage) },
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./pages/login.page').then((m) => m.LoginPage),
  },
  {
    path: '',
    canActivate: [authGuard],
    canActivateChild: [authGuard],
    children: [
      { path: '', loadComponent: () => import('./pages/my-ratings.page').then((m) => m.MyRatingsPage) },
      { path: 'rate', loadComponent: () => import('./pages/rate.page').then((m) => m.RatePage) },
      { path: 'product/:id', loadComponent: () => import('./pages/product.page').then((m) => m.ProductPage) },
      { path: 'groups', loadComponent: () => import('./pages/groups.page').then((m) => m.GroupsPage) },
      { path: 'groups/:id', loadComponent: () => import('./pages/group.page').then((m) => m.GroupPage) },
      { path: 'join/:code', loadComponent: () => import('./pages/join.page').then((m) => m.JoinPage) },
      { path: 'account', loadComponent: () => import('./pages/account.page').then((m) => m.AccountPage) },
    ],
  },
  { path: '**', redirectTo: '' },
];
