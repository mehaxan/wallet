import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { Api, errorText } from '../../core/api';
import { Session } from '../../core/session';
import { Toasts } from '../../core/ui-state';
import { WlAppBar, WlBanner, WlIcon } from '../../ui/ui';

interface BackupRun {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  status: string;
  fileName: string | null;
  sizeBytes: number | null;
  error: string | null;
}

interface BackupStatus {
  configured: boolean;
  last: BackupRun | null;
  lastOk: BackupRun | null;
  failing: boolean;
  keep: { daily: number; monthly: number };
}

/** Nightly encrypted backups and the full export (NFR-BKP-1, FR-RPT-3). Owner only. */
@Component({
  selector: 'wl-settings-data-page',
  imports: [DatePipe, WlAppBar, WlBanner, WlIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar title="Backup and export" [back]="true" />
  <div class="wl-page">
    @if (!owner) {
      <wl-banner tone="info" icon="info" title="The Owner manages this">Backups run every night and the Owner can download a full export of the household.</wl-banner>
    } @else {
      <section class="wl-section">
        <div class="wl-section-head"><span class="wl-section-title">Nightly backup</span></div>
        @if (status(); as s) {
          @if (!s.configured) {
            <wl-banner tone="warning" icon="alert" title="Backups are not set up">Set the backup and Google Drive settings on the server. See docs/runbooks/backup.md.</wl-banner>
          } @else if (s.failing) {
            <wl-banner tone="danger" icon="alert" title="The last backup failed">{{ s.last?.error || 'No backup has worked in the last 36 hours.' }}</wl-banner>
          } @else {
            <wl-banner tone="success" icon="check" title="Backups are working">Last good backup {{ s.lastOk?.finishedAt | date: 'd MMM, h:mm a' }}.</wl-banner>
          }
          <div class="wl-list">
            @if (s.lastOk; as ok) {
              <div class="wl-file">
                <span class="wl-file-icon"><wl-icon name="file" /></span>
                <span class="wl-file-main">
                  <span class="wl-file-name">{{ ok.fileName }}</span>
                  <span class="wl-file-meta">{{ size(ok.sizeBytes) }} · encrypted · Google Drive</span>
                </span>
                <span class="wl-file-date">{{ ok.finishedAt | date: 'd MMM' }}</span>
              </div>
            } @else {
              <div class="wl-list-empty">No backups yet.</div>
            }
          </div>
          <p class="wl-caption">Keeps the last {{ s.keep.daily }} daily backups and one for each of the last {{ s.keep.monthly }} months. Restoring is done on the server; see docs/runbooks/restore.md.</p>
          @if (s.configured) {
            <button type="button" class="wl-btn wl-btn-block" [disabled]="busy()" (click)="runNow()">{{ busy() ? 'Backing up…' : 'Back up now' }}</button>
          }
        } @else {
          <div class="wl-list-empty">Loading…</div>
        }
      </section>
      <section class="wl-section">
        <div class="wl-section-head"><span class="wl-section-title">Export</span></div>
        <div class="wl-card wl-stack">
          <span class="wl-caption">A zip with every entry, account, category, budget, template and the change history, as JSON and CSV. Open the CSV files in Excel or Google Sheets.</span>
          <a class="wl-btn wl-btn-primary wl-btn-block" href="/api/export" download><wl-icon name="download" [size]="18" /> Download everything</a>
        </div>
      </section>
      @if (error()) {
        <p class="wl-error-text" role="alert">{{ error() }}</p>
      }
    }
  </div>`,
})
export class DataPage implements OnInit {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  readonly owner = inject(Session).isOwner;
  readonly status = signal<BackupStatus | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    if (this.owner) void this.load();
  }

  async load(): Promise<void> {
    try {
      this.status.set(await this.api.get<BackupStatus>('/backup'));
    } catch (e) {
      this.error.set(errorText(e));
    }
  }

  size(bytes: number | null): string {
    if (!bytes) return '—';
    return bytes > 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  async runNow(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const r = await this.api.post<BackupRun>('/backup/run');
      if (r.status === 'ok') this.toasts.show('Backup saved');
      else this.error.set(r.error ?? 'The backup failed');
      await this.load();
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
}
