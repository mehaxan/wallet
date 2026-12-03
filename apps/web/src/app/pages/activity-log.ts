import { ChangeDetectionStrategy, Component } from '@angular/core';
import { WlAppBar } from '../ui/ui';

// TODO(stub): replace with the real screen.
@Component({
  selector: 'wl-activity-log-page',
  imports: [WlAppBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar title="ActivityLog" />`,
})
export class ActivityLogPage {}
