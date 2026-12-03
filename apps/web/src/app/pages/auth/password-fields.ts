import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { MIN_PASSWORD_LENGTH } from '@wallet/shared';

/** New password + confirm, with the length rule shown as help (FR-SEC-1). */
@Component({
  selector: 'wl-password-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  template: `<div class="wl-field" [class.wl-field-error]="tooShort()">
      <label [for]="prefix() + '-pw'">{{ label() }}</label>
      <div class="wl-field-box"><input [id]="prefix() + '-pw'" type="password" autocomplete="new-password" [value]="password()" (input)="password.set(val($event))" /></div>
      <span class="wl-field-help">At least {{ min }} characters. A short sentence is easy to remember.</span>
    </div>
    <div class="wl-field" [class.wl-field-error]="mismatch()">
      <label [for]="prefix() + '-pw2'">Type it again</label>
      <div class="wl-field-box"><input [id]="prefix() + '-pw2'" type="password" autocomplete="new-password" [value]="confirm()" (input)="confirm.set(val($event))" /></div>
      @if (mismatch()) {
        <span class="wl-field-help">The two passwords are different.</span>
      }
    </div>`,
})
export class WlPasswordFields {
  readonly min = MIN_PASSWORD_LENGTH;
  readonly label = input('Password');
  readonly prefix = input('pw');
  readonly password = model('');
  readonly confirm = model('');
  readonly tooShort = computed(() => this.password().length > 0 && this.password().length < MIN_PASSWORD_LENGTH);
  readonly mismatch = computed(() => this.confirm().length > 0 && this.confirm() !== this.password());

  val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }
}

export function passwordOk(password: string, confirm: string): boolean {
  return password.length >= MIN_PASSWORD_LENGTH && password === confirm;
}
