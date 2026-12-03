import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { formatTaka, parseTaka } from '@wallet/shared';
import { errorText, uuid } from '../core/api';
import { Store } from '../core/store';
import { Toasts } from '../core/ui-state';
import { TakaPipe, WlAppBar, WlBanner, WlEmpty } from '../ui/ui';

interface ReconcileResult {
  expected: number;
  counted: number;
  difference: number;
}

/** Count the cash in hand; the gap is recorded as Untracked (FR-ACC-3). */
@Component({
  selector: 'wl-reconcile-page',
  imports: [WlAppBar, WlBanner, WlEmpty, TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar title="Count cash" [back]="true" [subtitle]="account()?.name" />
  @if (account(); as a) {
    <div class="wl-page wl-page-narrow">
      <div class="wl-card">
        <span class="wl-card-label">Wallet expects</span>
        <span class="wl-amount wl-amount-lg">{{ expected() | taka }}</span>
        @if (store.pendingCount()) {
          <span class="wl-card-delta">Includes {{ store.pendingCount() }} change{{ store.pendingCount() > 1 ? 's' : '' }} not synced yet.</span>
        }
      </div>
      <div class="wl-field wl-field-amount">
        <label for="counted">Cash you counted</label>
        <div class="wl-field-box"><span class="wl-field-prefix">৳</span><input #ci id="counted" inputmode="decimal" autocomplete="off" placeholder="0" [value]="countedText()" (input)="countedText.set(ci.value)" (keydown.enter)="confirm()" /></div>
      </div>
      <div class="wl-field">
        <label for="c-note">Note (optional)</label>
        <div class="wl-field-box"><input #cn id="c-note" maxlength="200" placeholder="Cash count" [value]="note()" (input)="note.set(cn.value)" /></div>
      </div>
      @if (difference() !== null) {
        @if (difference() === 0) {
          <wl-banner tone="success" icon="check" title="All matches">Nothing to record.</wl-banner>
        } @else {
          <wl-banner tone="warning" icon="scale" [title]="difference()! < 0 ? formatTaka(-difference()!) + ' less than expected' : formatTaka(difference()!) + ' more than expected'">
            Recorded as {{ difference()! < 0 ? 'an expense' : 'income' }} in Untracked, so the balance matches what you have.
          </wl-banner>
        }
      }
      @if (error()) {
        <p class="wl-error-text" role="alert">{{ error() }}</p>
      }
      <button type="button" class="wl-btn wl-btn-primary wl-btn-block" [disabled]="difference() === null || saving()" (click)="confirm()">{{ difference() === 0 ? 'Done' : 'Record the difference' }}</button>
      <p class="wl-caption">Needs a connection, so the count uses the latest balance.</p>
    </div>
  } @else {
    <wl-empty icon="cash" title="Account not found" />
  }`,
})
export class ReconcilePage {
  readonly store = inject(Store);
  private readonly toasts = inject(Toasts);
  private readonly location = inject(Location);
  readonly id = input.required<string>();
  readonly formatTaka = formatTaka;

  readonly countedText = signal('');
  readonly note = signal('');
  readonly error = signal<string | null>(null);
  readonly saving = signal(false);

  readonly account = computed(() => this.store.accountById().get(this.id()) ?? null);
  readonly expected = computed(() => this.store.balances().get(this.id()) ?? this.account()?.openingBalance ?? 0);
  readonly counted = computed(() => (this.countedText().trim() ? parseTaka(this.countedText()) : null));
  readonly difference = computed(() => {
    const c = this.counted();
    return c === null || c < 0 ? null : c - this.expected();
  });

  async confirm(): Promise<void> {
    const counted = this.counted();
    if (counted === null || counted < 0) return void this.error.set('Enter the amount you counted');
    if (this.difference() === 0) {
      this.toasts.show('All matches');
      return this.location.back();
    }
    this.saving.set(true);
    try {
      const r = await this.store.mutate((api) => api.post<ReconcileResult>(`/accounts/${this.id()}/reconcile`, { txnId: uuid(), counted, note: this.note().trim() || undefined }));
      this.toasts.show(r.difference === 0 ? 'All matches' : `Recorded ${formatTaka(Math.abs(r.difference))} as Untracked`);
      this.location.back();
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving.set(false);
    }
  }
}
