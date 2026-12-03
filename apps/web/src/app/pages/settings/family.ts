import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, type OnInit } from '@angular/core';
import type { InviteInfo, Member } from '@wallet/shared';
import { Api, errorText } from '../../core/api';
import { Session } from '../../core/session';
import { Store } from '../../core/store';
import { Toasts } from '../../core/ui-state';
import { WlAppBar, WlBanner, WlDialog, WlIcon } from '../../ui/ui';

export const WEEKDAYS = [
  { value: 6, label: 'Saturday' }, { value: 0, label: 'Sunday' }, { value: 1, label: 'Monday' }, { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' }, { value: 4, label: 'Thursday' }, { value: 5, label: 'Friday' },
];

/** Household settings, members, invite and reset links (FR-HHD-1, FR-SEC-5, FR-SET-1). */
@Component({
  selector: 'wl-settings-family-page',
  imports: [DatePipe, WlAppBar, WlBanner, WlDialog, WlIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar title="Family" [back]="true" />
  <div class="wl-page">
    <form class="wl-stack wl-card" (submit)="save(); $event.preventDefault()">
      <span class="wl-card-label">Household</span>
      <div class="wl-field">
        <label for="fm-name">Name</label>
        <div class="wl-field-box"><input id="fm-name" maxlength="60" [disabled]="!owner" [value]="name()" (input)="name.set(val($event))" /></div>
      </div>
      <div class="wl-grid-2">
        <div class="wl-field">
          <label for="fm-month">Month starts on day</label>
          <div class="wl-field-box">
            <select id="fm-month" class="wl-native" [disabled]="!owner" (change)="monthStart.set(num($event))">
              @for (d of days; track d) {
                <option [value]="d" [selected]="d === monthStart()">{{ d }}</option>
              }
            </select>
          </div>
        </div>
        <div class="wl-field">
          <label for="fm-week">Week starts on</label>
          <div class="wl-field-box">
            <select id="fm-week" class="wl-native" [disabled]="!owner" (change)="weekStart.set(num($event))">
              @for (w of weekdays; track w.value) {
                <option [value]="w.value" [selected]="w.value === weekStart()">{{ w.label }}</option>
              }
            </select>
          </div>
        </div>
      </div>
      @if (owner) {
        <button type="submit" class="wl-btn wl-btn-primary" [disabled]="busy() || !dirty() || !name().trim()">Save</button>
      } @else {
        <span class="wl-caption">Only the Owner can change these.</span>
      }
    </form>

    <section class="wl-section">
      <div class="wl-section-head"><span class="wl-section-title">People</span></div>
      <div class="wl-list">
        @for (m of store.members(); track m.userId) {
          <div class="wl-prow">
            <span class="wl-avatar" [class.is-brand]="m.role === 'owner'" style="width: 36px; height: 36px">{{ m.name.charAt(0).toUpperCase() }}</span>
            <span class="wl-prow-main">
              <span class="wl-prow-name">{{ m.name }}{{ m.userId === meId() ? ' (you)' : '' }}</span>
              <span class="wl-prow-meta">{{ m.role === 'owner' ? 'Owner' : 'Member' }} · {{ m.email }}</span>
            </span>
            @if (owner && m.userId !== meId()) {
              <button type="button" class="wl-btn" (click)="resetFor.set(m)">Reset</button>
            }
          </div>
        }
      </div>
    </section>

    @if (owner) {
      <section class="wl-section">
        <div class="wl-section-head"><span class="wl-section-title">Invite links</span></div>
        @if (link(); as l) {
          <wl-banner tone="success" icon="link" [title]="l.title">
            <span class="wl-mono wl-break">{{ l.url }}</span>
            <span class="wl-caption">Works once. Expires {{ l.expiresAt | date: 'd MMM, h:mm a' }}. Send it by a private message.</span>
            <span class="wl-row" style="margin-top: 8px">
              <button type="button" class="wl-btn" (click)="copy(l.url)"><wl-icon name="copy" [size]="18" /> Copy</button>
              @if (canShare) {
                <button type="button" class="wl-btn" (click)="share(l.url)">Share</button>
              }
            </span>
          </wl-banner>
        }
        <div class="wl-list">
          @for (i of invites(); track i.id) {
            <div class="wl-prow">
              <span class="wl-prow-main">
                <span class="wl-prow-name">{{ i.kind === 'reset' ? 'Reset link for ' + memberName(i.forUserId) : 'Invite for a Member' }}</span>
                <span class="wl-prow-meta">Expires {{ i.expiresAt | date: 'd MMM, h:mm a' }}</span>
              </span>
              <button type="button" class="wl-btn wl-btn-danger" [disabled]="busy()" (click)="revoke(i)">Revoke</button>
            </div>
          } @empty {
            <div class="wl-list-empty">No open links.</div>
          }
        </div>
        <button type="button" class="wl-btn wl-btn-block" [disabled]="busy()" (click)="invite()"><wl-icon name="plus" [size]="18" /> Create invite link</button>
        <p class="wl-caption">Wallet sends no email. Copy the link and send it yourself. It works once and expires in 3 days.</p>
      </section>
    }
    @if (error()) {
      <p class="wl-error-text" role="alert">{{ error() }}</p>
    }
  </div>
  <wl-dialog [open]="!!resetFor()" [title]="'Reset ' + (resetFor()?.name ?? '') + '?'" confirmLabel="Reset" [destructive]="true" [busy]="busy()" (confirmed)="reset()" (cancelled)="resetFor.set(null)">
    They are signed out everywhere and their password and authenticator stop working. You get a one-time link to send them so they can set up again. Their entries are kept.
  </wl-dialog>`,
})
export class FamilyPage implements OnInit {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly toasts = inject(Toasts);
  readonly store = inject(Store);
  readonly owner = this.session.isOwner;
  readonly days = Array.from({ length: 28 }, (_, i) => i + 1);
  readonly weekdays = WEEKDAYS;
  readonly canShare = typeof navigator !== 'undefined' && 'share' in navigator;
  readonly name = signal('');
  readonly monthStart = signal(1);
  readonly weekStart = signal(6);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly invites = signal<InviteInfo[]>([]);
  readonly link = signal<{ title: string; url: string; expiresAt: string } | null>(null);
  readonly resetFor = signal<Member | null>(null);
  readonly meId = computed(() => this.session.me()?.user.id);
  readonly dirty = computed(() => {
    const h = this.store.household();
    return !!h && (h.name !== this.name().trim() || h.monthStartDay !== this.monthStart() || h.weekStartDay !== this.weekStart());
  });

  constructor() {
    effect(() => {
      const h = this.store.household();
      if (!h) return;
      this.name.set(h.name);
      this.monthStart.set(h.monthStartDay);
      this.weekStart.set(h.weekStartDay);
    });
  }

  ngOnInit(): void {
    if (this.owner) void this.loadInvites();
  }

  val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  num(e: Event): number {
    return Number((e.target as HTMLSelectElement).value);
  }

  memberName(id: string | null): string {
    return this.store.memberName(id);
  }

  private async loadInvites(): Promise<void> {
    try {
      this.invites.set(await this.api.get<InviteInfo[]>('/household/invites'));
    } catch (e) {
      this.error.set(errorText(e));
    }
  }

  private async run(fn: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await fn();
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }

  save(): Promise<void> {
    return this.run(async () => {
      await this.store.mutate((api) => api.patch('/household', { name: this.name().trim(), monthStartDay: this.monthStart(), weekStartDay: this.weekStart() }));
      await this.session.refresh();
      this.toasts.show('Saved');
    });
  }

  invite(): Promise<void> {
    return this.run(async () => {
      const r = await this.api.post<{ url: string; invite: InviteInfo }>('/household/invites');
      this.link.set({ title: 'Invite link ready', url: r.url, expiresAt: r.invite.expiresAt });
      await this.loadInvites();
    });
  }

  revoke(i: InviteInfo): Promise<void> {
    return this.run(async () => {
      await this.api.delete(`/household/invites/${i.id}`);
      if (this.link()) this.link.set(null);
      await this.loadInvites();
      this.toasts.show('Link revoked');
    });
  }

  reset(): Promise<void> {
    const m = this.resetFor();
    if (!m) return Promise.resolve();
    return this.run(async () => {
      const r = await this.api.post<{ url: string; invite: InviteInfo }>(`/household/members/${m.userId}/reset`);
      this.resetFor.set(null);
      this.link.set({ title: `Reset link for ${m.name}`, url: r.url, expiresAt: r.invite.expiresAt });
      await this.loadInvites();
    });
  }

  async copy(url: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
      this.toasts.show('Link copied');
    } catch {
      this.toasts.error('Could not copy. Select the link and copy it by hand.');
    }
  }

  async share(url: string): Promise<void> {
    try {
      await navigator.share({ title: 'Wallet', text: 'Your link to Wallet', url });
    } catch {
      // cancelled
    }
  }
}
