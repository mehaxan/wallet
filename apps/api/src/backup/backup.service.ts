import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { desc, eq } from 'drizzle-orm';
import { spawn } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { config } from '../config';
import { DbService } from '../db/db.service';
import { backupRuns } from '../db/schema';
import { filesToDelete, type BackupFile } from './retention';

/** Run pg_dump and collect its output (plain SQL). */
function pgDump(url: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const p = spawn('pg_dump', ['--no-owner', '--no-privileges', '--format=plain', url], { stdio: ['ignore', 'pipe', 'pipe'] });
    const out: Buffer[] = [];
    let err = '';
    p.stdout.on('data', (c: Buffer) => out.push(c));
    p.stderr.on('data', (c: Buffer) => (err += c.toString()));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`pg_dump exited ${code}: ${err.slice(0, 300)}`))));
  });
}

/** Encrypt to an age public key; only the offline private key can read it. */
async function encrypt(data: Uint8Array, recipient: string): Promise<Uint8Array> {
  const age = await import('age-encryption');
  const e = new age.Encrypter();
  e.addRecipient(recipient);
  return e.encrypt(data);
}

class Drive {
  private token: string | null = null;

  constructor(private readonly c: ReturnType<typeof config>) {}

  private async accessToken(): Promise<string> {
    if (this.token) return this.token;
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: this.c.GOOGLE_CLIENT_ID!, client_secret: this.c.GOOGLE_CLIENT_SECRET!, refresh_token: this.c.GOOGLE_REFRESH_TOKEN!, grant_type: 'refresh_token' }),
    });
    if (!r.ok) throw new Error(`Drive token refresh failed (${r.status})`);
    this.token = ((await r.json()) as { access_token: string }).access_token;
    return this.token;
  }

  async upload(name: string, data: Uint8Array): Promise<string> {
    const boundary = 'wallet' + Date.now();
    const meta = JSON.stringify({ name, parents: [this.c.GOOGLE_DRIVE_FOLDER_ID], mimeType: 'application/octet-stream' });
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\ncontent-type: application/octet-stream\r\n\r\n`),
      Buffer.from(data),
      Buffer.from(`\r\n--${boundary}--`),
    ]);
    const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
      method: 'POST', headers: { authorization: `Bearer ${await this.accessToken()}`, 'content-type': `multipart/related; boundary=${boundary}` }, body,
    });
    if (!r.ok) throw new Error(`Drive upload failed (${r.status})`);
    return ((await r.json()) as { id: string }).id;
  }

  async list(): Promise<BackupFile[]> {
    const out: BackupFile[] = [];
    let pageToken = '';
    do {
      const q = encodeURIComponent(`'${this.c.GOOGLE_DRIVE_FOLDER_ID}' in parents and trashed = false and name contains 'wallet-'`);
      const r = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=nextPageToken,files(id,name)&pageSize=200${pageToken ? `&pageToken=${pageToken}` : ''}`, {
        headers: { authorization: `Bearer ${await this.accessToken()}` },
      });
      if (!r.ok) throw new Error(`Drive list failed (${r.status})`);
      const j = (await r.json()) as { files: BackupFile[]; nextPageToken?: string };
      out.push(...j.files);
      pageToken = j.nextPageToken ?? '';
    } while (pageToken);
    return out;
  }

  async remove(id: string): Promise<void> {
    const r = await fetch(`https://www.googleapis.com/drive/v3/files/${id}`, { method: 'DELETE', headers: { authorization: `Bearer ${await this.accessToken()}` } });
    if (!r.ok && r.status !== 404) throw new Error(`Drive delete failed (${r.status})`);
  }
}

/**
 * Nightly encrypted backup to the Owner's Google Drive (NFR-BKP-1, D10):
 * pg_dump → gzip → age encryption to a public key → Drive (drive.file scope),
 * then retention. Setup: docs/runbooks/backup.md.
 */
@Injectable()
export class BackupService {
  private readonly log = new Logger('Backup');

  constructor(private readonly dbs: DbService) {}

  configured(): boolean {
    const c = config();
    return !!(c.BACKUP_AGE_RECIPIENT && c.GOOGLE_CLIENT_ID && c.GOOGLE_CLIENT_SECRET && c.GOOGLE_REFRESH_TOKEN && c.GOOGLE_DRIVE_FOLDER_ID);
  }

  @Cron('0 21 * * *', { name: 'nightly-backup', timeZone: 'UTC' }) // 03:00 Asia/Dhaka
  async nightly(): Promise<void> {
    if (config().JOBS === 'false' || !this.configured()) return;
    await this.run();
  }

  async run(): Promise<typeof backupRuns.$inferSelect> {
    const c = config();
    const [run] = await this.dbs.db.insert(backupRuns).values({ status: 'running' }).returning();
    try {
      if (!this.configured()) throw new Error('Backup is not configured');
      const dump = await pgDump(process.env.DATABASE_URL ?? c.DATABASE_URL);
      const sealed = await encrypt(gzipSync(dump), c.BACKUP_AGE_RECIPIENT!);
      const iso = new Date().toISOString();
      const name = `wallet-${iso.slice(0, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}Z.sql.gz.age`;
      const drive = new Drive(c);
      await drive.upload(name, sealed);
      for (const f of filesToDelete(await drive.list(), c.BACKUP_KEEP_DAILY, c.BACKUP_KEEP_MONTHLY)) await drive.remove(f.id);
      const [done] = await this.dbs.db.update(backupRuns).set({ status: 'ok', finishedAt: new Date().toISOString(), fileName: name, sizeBytes: sealed.length }).where(eq(backupRuns.id, run.id)).returning();
      this.log.log(`Backup ${name} uploaded (${sealed.length} bytes)`);
      return done;
    } catch (e) {
      const message = (e as Error).message.slice(0, 500);
      this.log.error(`Backup failed: ${message}`);
      const [failed] = await this.dbs.db.update(backupRuns).set({ status: 'failed', finishedAt: new Date().toISOString(), error: message }).where(eq(backupRuns.id, run.id)).returning();
      return failed;
    }
  }

  async status() {
    const recent = await this.dbs.db.select().from(backupRuns).orderBy(desc(backupRuns.startedAt)).limit(10);
    const lastOk = recent.find((r) => r.status === 'ok') ?? null;
    const last = recent[0] ?? null;
    // Failing if the last run failed or nothing succeeded in 36 hours.
    const stale = !lastOk || Date.now() - Date.parse(lastOk.finishedAt ?? lastOk.startedAt) > 36 * 3_600_000;
    return { configured: this.configured(), last, lastOk, failing: this.configured() && (last?.status === 'failed' || stale), keep: { daily: config().BACKUP_KEEP_DAILY, monthly: config().BACKUP_KEEP_MONTHLY } };
  }
}
