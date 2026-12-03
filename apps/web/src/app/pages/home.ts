import { ChangeDetectionStrategy, Component } from '@angular/core';
import { WlAppBar } from '../ui/ui';

// TODO(stub): replace with the real screen.
@Component({
  selector: 'wl-home-page',
  imports: [WlAppBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar title="Home" />`,
})
export class HomePage {}
