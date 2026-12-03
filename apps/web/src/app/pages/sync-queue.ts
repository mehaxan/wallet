import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Store, type OutboxOp } from '../core/store';
import { Toasts } from '../core/ui-state';
import { WlAppBar, WlDialog, WlEmpty } from '../ui/ui';

/** Changes made on this device that the server has not confirmed yet (NFR-OFL-1, FR-TXN-5). */
@Component({
  selector: 'wl-sync-queue-page',
  imports: [DatePipe, WlAppBar, WlDialog, WlEmpty],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar title="Waiting to sync" [subtitle]="subtitle()" [back]="true" />
  <div class="wl-page">
    @if (store.outbox().length) {
      @if (store.syncState() === 'offline') {
        <p class="wl-caption">You are offline. These are saved on this device and are sent when you are back online.</p>
      }
      <div class="wl-list">
        @for (op of store.outbox(); track op.id) {
          <div class="wl-prow">
            <span class="wl-prow-main">
              <span class="wl-prow-name">{{ op.label }}</span>
              <span class="wl-prow-meta">{{ op.createdAt | date: 'd MMM, h:mm a' }} · {{ op.status === 'failed' ? 'Not saved' : 'Waiting' }}</span>
              @if (op.error) {
                <span class="wl-prow-meta wl-sync-failed">{{ op.error }}</span>
              }
            </span>
            @if (op.status === 'failed') {
              <span class="wl-row">
                <button type="button" class="wl-btn" (click)="store.retry(op.id)">Retry</button>
                <button type="button" class="wl-btn wl-btn-danger" (click)="discarding.set(op)">Discard</button>
              </span>
            } @else {
              <span class="wl-chip">Pending</span>
            }
          </div>
        }
      </div>
      <button type="button" class="wl-btn wl-btn-block" (click)="syncNow()">Try to sync now</button>
    } @else {
      <wl-empty icon="check" title="Everything is saved" [body]="last()" />
    }
  </div>
  <wl-dialog [open]="!!discarding()" title="Discard this change?" confirmLabel="Discard" [destructive]="true" (confirmed)="discard()" (cancelled)="discarding.set(null)">
    “{{ discarding()?.label }}” was never saved on the server. Discarding removes it from this device for good.
  </wl-dialog>`,
})
export class SyncQueuePage {
  readonly store = inject(Store);
  private readonly toasts = inject(Toasts);
  readonly discarding = signal<OutboxOp | null>(null);

  subtitle(): string | null {
    const n = this.store.outbox().length;
    return n ? `${n} change${n === 1 ? '' : 's'}` : null;
  }

  last(): string {
    const t = this.store.lastSyncedAt();
    return t ? `Last synced ${new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.` : 'Changes on this device reach the server within seconds.';
  }

  async syncNow(): Promise<void> {
    await this.store.pull().catch(() => undefined);
    await this.store.flush();
    if (!this.store.outbox().length) this.toasts.show('All changes saved');
  }

  async discard(): Promise<void> {
    const op = this.discarding();
    this.discarding.set(null);
    if (op) await this.store.discard(op.id);
  }
}
