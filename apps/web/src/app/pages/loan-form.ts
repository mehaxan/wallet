import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  loanOpening,
  parseTaka,
  poishaToInput,
  todayLocal,
  type Account,
} from '@wallet/shared';
import { errorText, uuid } from '../core/api';
import { Store } from '../core/store';
import { Toasts } from '../core/ui-state';
import { WlSeg, WlSheet, WlSwitch, type SegOption } from '../ui/ui';

type Start = 'none' | 'owes_you' | 'you_owe';

const START_OPTIONS: SegOption[] = [
  { value: 'none', label: 'Nothing yet' },
  { value: 'owes_you', label: 'They owe me', tone: 'income' },
  { value: 'you_owe', label: 'I owe them', tone: 'expense' },
];

/** New or edit sheet for a loan or due (FR-ACC-5). A loan is an account of type `loan`. */
@Component({
  selector: 'wl-loan-form',
  imports: [WlSheet, WlSeg, WlSwitch],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-sheet
    [open]="open()"
    [title]="loan() ? 'Edit loan' : 'New loan or due'"
    (closed)="closed.emit()"
  >
    <div class="wl-field">
      <label for="l-name">Person or shop</label>
      <div class="wl-field-box">
        <input
          #ln
          id="l-name"
          maxlength="40"
          placeholder="Name"
          autocomplete="off"
          [value]="name()"
          (input)="name.set(ln.value)"
        />
      </div>
    </div>
    <wl-seg
      label="Already owed"
      [options]="startOptions"
      [value]="start()"
      (valueChange)="start.set($any($event))"
    />
    @if (start() !== 'none') {
      <div class="wl-grid-2">
        <div class="wl-field wl-field-amount">
          <label for="l-open">Amount</label>
          <div class="wl-field-box">
            <span class="wl-field-prefix">৳</span
            ><input
              #lo
              id="l-open"
              inputmode="decimal"
              placeholder="0"
              [value]="amount()"
              (input)="amount.set(lo.value)"
            />
          </div>
        </div>
        <div class="wl-field">
          <label for="l-date">As of</label>
          <div class="wl-field-box">
            <input
              #ld
              id="l-date"
              type="date"
              [max]="today"
              [value]="date()"
              (change)="ld.value && date.set(ld.value)"
            />
          </div>
        </div>
      </div>
    }
    <p class="wl-caption">
      @if (loan()) {
        Money given or received is recorded as entries, so it isn't changed
        here.
      } @else {
        For a new loan leave this as "Nothing yet", then record the money you
        give or get.
      }
    </p>
    @if (loan()) {
      <div class="wl-row-between">
        <div>
          <div class="wl-menu-title">Archived</div>
          <div class="wl-caption">
            Hidden from Loans and Home. History stays.
          </div>
        </div>
        <wl-switch
          label="Archived"
          [checked]="archived()"
          (checkedChange)="archived.set($event)"
        />
      </div>
    }
    @if (error()) {
      <p class="wl-error-text" role="alert">{{ error() }}</p>
    }
    <button
      foot
      type="button"
      class="wl-btn wl-btn-primary wl-btn-block"
      [disabled]="saving()"
      (click)="save()"
    >
      Save
    </button>
  </wl-sheet>`,
})
export class WlLoanForm {
  private readonly store = inject(Store);
  private readonly toasts = inject(Toasts);
  readonly open = input(false);
  /** The loan to edit; null for a new one. */
  readonly loan = input<Account | null>(null);
  readonly closed = output<void>();
  readonly saved = output<string>();

  readonly startOptions = START_OPTIONS;
  readonly today = todayLocal();
  readonly name = signal('');
  readonly start = signal<Start>('none');
  readonly amount = signal('');
  readonly date = signal(this.today);
  readonly archived = signal(false);
  readonly error = signal<string | null>(null);
  readonly saving = signal(false);

  constructor() {
    // Fill the form each time the sheet opens.
    effect(() => {
      if (!this.open()) return;
      const l = this.loan();
      untracked(() => {
        this.name.set(l?.name ?? '');
        const ob = l?.openingBalance ?? 0;
        this.start.set(ob > 0 ? 'owes_you' : ob < 0 ? 'you_owe' : 'none');
        this.amount.set(ob ? poishaToInput(Math.abs(ob)) : '');
        this.date.set(l?.openingDate ?? this.today);
        this.archived.set(l?.archived ?? false);
        this.error.set(null);
      });
    });
  }

  async save(): Promise<void> {
    const name = this.name().trim();
    if (!name) return void this.error.set('Who is it with? Enter a name');
    const start = this.start();
    let openingBalance = 0;
    if (start !== 'none') {
      const typed = parseTaka(this.amount());
      if (typed === null || typed <= 0)
        return void this.error.set(
          'Enter the amount already owed, or choose "Nothing yet"',
        );
      openingBalance = loanOpening(typed, start);
    }
    const body = {
      name,
      type: 'loan',
      openingBalance,
      openingDate:
        start === 'none'
          ? (this.loan()?.openingDate ?? this.today)
          : this.date(),
    };
    this.saving.set(true);
    try {
      const l = this.loan();
      if (l) {
        await this.store.mutate((api) =>
          api.patch(`/accounts/${l.id}`, {
            ...body,
            archived: this.archived(),
          }),
        );
        this.toasts.show('Loan saved');
        this.saved.emit(l.id);
      } else {
        const id = uuid();
        await this.store.mutate((api) =>
          api.post('/accounts', {
            id,
            ...body,
            sortOrder: this.store.accountsAll().length,
          }),
        );
        this.toasts.show(`Added ${name}`);
        this.saved.emit(id);
      }
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving.set(false);
    }
  }
}
