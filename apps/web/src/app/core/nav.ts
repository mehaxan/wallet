import { Location } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';

/**
 * Back inside the app, or to a fallback when the page was opened directly
 * (a home-screen shortcut, a notification, a shared link).
 */
@Injectable({ providedIn: 'root' })
export class Nav {
  private readonly router = inject(Router);
  private readonly location = inject(Location);

  back(fallback = '/'): void {
    if (this.router.lastSuccessfulNavigation()?.previousNavigation) this.location.back();
    else void this.router.navigateByUrl(fallback, { replaceUrl: true });
  }
}
