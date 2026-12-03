/**
 * Server commands, run in the Railway shell or locally:
 *   node dist/apps/api/main.js migrate
 *   node dist/apps/api/main.js reset-owner --email owner@example.com
 *   node dist/apps/api/main.js seed-sample --years 5        (staging and performance tests only)
 *   node dist/apps/api/main.js import --file export.zip      (into an empty database)
 *   node dist/apps/api/main.js backup                        (run one backup now)
 */
import { NestFactory } from '@nestjs/core';
import { readFileSync } from 'node:fs';
import { AppModule } from './app/app.module';
import { AuthService } from './auth/auth.service';
import { BackupService } from './backup/backup.service';
import { DbService } from './db/db.service';
import { importExport } from './db/import';
import { seedSample } from './db/sample';

function arg(args: string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}

export async function runCli(args: string[]): Promise<number> {
  process.env.JOBS = 'false';
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['warn', 'error'] });
  try {
    const db = app.get(DbService);
    switch (args[0]) {
      case 'migrate':
        await db.migrate();
        console.log('Migrations applied');
        return 0;
      case 'reset-owner': {
        const email = arg(args, 'email');
        if (!email) throw new Error('Usage: reset-owner --email <owner email>');
        const url = await app.get(AuthService).resetOwnerLink(email);
        console.log(`All sessions for ${email} were signed out.\nOpen this link within 24 hours to set a new password and authenticator:\n\n${url}\n`);
        return 0;
      }
      case 'seed-sample': {
        if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SAMPLE !== 'true') throw new Error('Refusing to add sample data in production');
        await db.migrate();
        const r = await seedSample(db, { years: Number(arg(args, 'years') ?? 1), email: arg(args, 'email') ?? 'owner@example.com', password: arg(args, 'password') ?? 'sample-password-123' });
        console.log(`Sample household ready: ${r.transactions} entries. Sign in as ${r.email} / ${r.password}. TOTP secret: ${r.totpSecret}`);
        return 0;
      }
      case 'import': {
        const file = arg(args, 'file');
        if (!file) throw new Error('Usage: import --file <wallet-export.zip>');
        await db.migrate();
        const r = await importExport(db, readFileSync(file));
        console.log(`Imported ${r.rows} rows for household ${r.householdId}. Users must reset their sign-in: run reset-owner.`);
        return 0;
      }
      case 'backup': {
        const r = await app.get(BackupService).run();
        console.log(`Backup ${r.status}${r.fileName ? `: ${r.fileName}` : ''}${r.error ? ` (${r.error})` : ''}`);
        return r.status === 'ok' ? 0 : 1;
      }
      default:
        console.error(`Unknown command "${args[0]}". Commands: migrate, reset-owner, seed-sample, import, backup`);
        return 2;
    }
  } finally {
    await app.close();
  }
}
