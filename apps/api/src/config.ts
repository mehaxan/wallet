import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(3000),
  DATABASE_URL: z.string().default('postgres://wallet:wallet@localhost:5439/wallet'),
  APP_URL: z.string().default('http://localhost:4200'),
  SETUP_TOKEN: z.string().optional(),
  TOTP_ENCRYPTION_KEY: z.string().optional(),
  MIN_CLIENT_VERSION: z.string().default('0.0.0'),
  WEB_DIST: z.string().optional(),
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  BACKUP_AGE_RECIPIENT: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REFRESH_TOKEN: z.string().optional(),
  GOOGLE_DRIVE_FOLDER_ID: z.string().optional(),
  BACKUP_KEEP_DAILY: z.coerce.number().int().default(30),
  BACKUP_KEEP_MONTHLY: z.coerce.number().int().default(12),
  /** Set to "false" to stop the app's scheduled jobs (tests, one-off CLI runs). */
  JOBS: z.string().default('true'),
});

export type Config = z.infer<typeof schema>;

let cached: Config | null = null;

export function config(): Config {
  if (!cached) {
    const parsed = schema.parse(process.env);
    if (parsed.NODE_ENV === 'production' && !parsed.TOTP_ENCRYPTION_KEY) {
      throw new Error('TOTP_ENCRYPTION_KEY must be set in production');
    }
    cached = parsed;
  }
  return cached;
}

/** For tests that change the environment. */
export function resetConfig(): void {
  cached = null;
}
