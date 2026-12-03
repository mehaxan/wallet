import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { WlAppBar, WlEmpty } from '../ui/ui';

/** Savings goals are planned for a later release (milestone "Later"). */
@Component({
  selector: 'wl-goals-page',
  imports: [RouterLink, WlAppBar, WlEmpty],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wl-appbar title="Goals" [back]="true" />
    <div class="wl-page">
      <wl-empty icon="goals" title="Goals are coming later"
        body="Soon you'll be able to save towards a target, like school fees or a trip, and see if you're on pace. For now, track savings with the Savings category and budgets.">
        <a class="wl-btn wl-btn-primary" routerLink="/budgets">Go to budgets</a>
      </wl-empty>
    </div>
  `,
})
export class GoalsPage {}
