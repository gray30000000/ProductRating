import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding, withHashLocation } from '@angular/router';

import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Hash URLs (#/groups) so deep links work on GitHub Pages, which has no server-side routing.
    provideRouter(routes, withHashLocation(), withComponentInputBinding()),
  ],
};
