import { ChangeDetectionStrategy, Component } from '@angular/core';
import { WlAppBar } from '../ui/ui';

// TODO(stub): replace with the real screen.
@Component({
  selector: 'wl-about-page',
  imports: [WlAppBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar title="About" />`,
})
export class AboutPage {}
