import { ChangeDetectionStrategy, Component } from '@angular/core';
import { WlAppBar } from '../../ui/ui';

// TODO(stub): replace with the real screen.
@Component({
  selector: 'wl-settings-family-page',
  imports: [WlAppBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar title="Family" />`,
})
export class FamilyPage {}
