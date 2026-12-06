import { inject } from '@angular/core';
import { Router, type CanActivateFn, type Route } from '@angular/router';
import { Session } from './core/session';
import { Shell } from './shell';

/** Signed in with both factors. Setup not finished → the welcome wizard. */
const signedIn: CanActivateFn = async () => {
  const s = inject(Session);
  const router = inject(Router);
  await s.ready();
  if (s.state() !== 'ready') return router.parseUrl(s.home());
  if (!s.me()?.household) return router.parseUrl('/signin');
  return true;
};

const setupDone: CanActivateFn = async () => {
  const s = inject(Session);
  const router = inject(Router);
  await s.ready();
  return s.me()?.household?.setupCompleted ? true : router.parseUrl('/welcome');
};

/** Auth screens: once fully signed in, go home instead. */
const signedOut: CanActivateFn = async () => {
  const s = inject(Session);
  const router = inject(Router);
  await s.ready();
  return s.state() === 'ready' ? router.parseUrl(s.home()) : true;
};

const page = (path: string, load: Route['loadComponent'], extra: Partial<Route> = {}): Route => ({ path, loadComponent: load, ...extra });

export const appRoutes: Route[] = [
  page('signin', () => import('./pages/auth/signin').then((m) => m.SignInPage), { canActivate: [signedOut], title: 'Sign in · Wallet' }),
  page('setup', () => import('./pages/auth/setup').then((m) => m.SetupPage), { canActivate: [signedOut], title: 'Set up · Wallet' }),
  page('join/:token', () => import('./pages/auth/join').then((m) => m.JoinPage), { title: 'Join · Wallet' }),
  page('verify', () => import('./pages/auth/verify').then((m) => m.VerifyPage), { canActivate: [signedOut], title: 'Verify · Wallet' }),
  page('enroll', () => import('./pages/auth/enroll').then((m) => m.EnrollPage), { title: 'Authenticator · Wallet' }),
  page('welcome', () => import('./pages/welcome').then((m) => m.WelcomePage), { canActivate: [signedIn], title: 'Welcome · Wallet' }),
  {
    path: '',
    component: Shell,
    canActivate: [signedIn, setupDone],
    children: [
      page('', () => import('./pages/home').then((m) => m.HomePage), { pathMatch: 'full', title: 'Wallet' }),
      page('activity', () => import('./pages/activity').then((m) => m.ActivityPage), { title: 'Activity · Wallet' }),
      page('search', () => import('./pages/activity').then((m) => m.ActivityPage), { data: { search: true }, title: 'Search · Wallet' }),
      page('add', () => import('./pages/add').then((m) => m.AddPage), { title: 'Add entry · Wallet' }),
      page('entry/:id', () => import('./pages/entry').then((m) => m.EntryPage), { title: 'Entry · Wallet' }),
      page('split/:groupId', () => import('./pages/split').then((m) => m.SplitPage), { title: 'Split · Wallet' }),
      page('budgets', () => import('./pages/budgets').then((m) => m.BudgetsPage), { title: 'Budgets · Wallet' }),
      page('goals', () => import('./pages/goals').then((m) => m.GoalsPage), { title: 'Goals · Wallet' }),
      page('reports', () => import('./pages/reports').then((m) => m.ReportsPage), { title: 'Reports · Wallet' }),
      page('trends', () => import('./pages/trends').then((m) => m.TrendsPage), { title: 'Trends · Wallet' }),
      page('review', () => import('./pages/review').then((m) => m.ReviewPage), { title: 'Weekly review · Wallet' }),
      page('templates', () => import('./pages/templates').then((m) => m.TemplatesPage), { title: 'Templates · Wallet' }),
      page('templates/:id', () => import('./pages/template-edit').then((m) => m.TemplateEditPage), { title: 'Template · Wallet' }),
      page('accounts', () => import('./pages/accounts').then((m) => m.AccountsPage), { title: 'Accounts · Wallet' }),
      page('loans', () => import('./pages/loans').then((m) => m.LoansPage), { title: 'Loans · Wallet' }),
      page('loans/:id', () => import('./pages/loan').then((m) => m.LoanPage), { title: 'Loan · Wallet' }),
      page('accounts/:id/count', () => import('./pages/reconcile').then((m) => m.ReconcilePage), { title: 'Count cash · Wallet' }),
      page('more', () => import('./pages/more').then((m) => m.MorePage), { title: 'More · Wallet' }),
      page('more/sync', () => import('./pages/sync-queue').then((m) => m.SyncQueuePage), { title: 'Waiting to sync · Wallet' }),
      page('activity-log', () => import('./pages/activity-log').then((m) => m.ActivityLogPage), { title: 'Activity log · Wallet' }),
      page('settings/family', () => import('./pages/settings/family').then((m) => m.FamilyPage), { title: 'Family · Wallet' }),
      page('settings/categories', () => import('./pages/settings/categories').then((m) => m.CategoriesPage), { title: 'Categories · Wallet' }),
      page('settings/categories/:id', () => import('./pages/settings/category-edit').then((m) => m.CategoryEditPage), { title: 'Category · Wallet' }),
      page('settings/security', () => import('./pages/settings/security').then((m) => m.SecurityPage), { title: 'Security · Wallet' }),
      page('settings/data', () => import('./pages/settings/data').then((m) => m.DataPage), { title: 'Backup and export · Wallet' }),
      page('settings/reminders', () => import('./pages/settings/reminders').then((m) => m.RemindersPage), { title: 'Reminders · Wallet' }),
      page('settings/appearance', () => import('./pages/settings/appearance').then((m) => m.AppearancePage), { title: 'Appearance · Wallet' }),
      page('about', () => import('./pages/about').then((m) => m.AboutPage), { title: 'About · Wallet' }),
    ],
  },
  { path: '**', redirectTo: '' },
];
