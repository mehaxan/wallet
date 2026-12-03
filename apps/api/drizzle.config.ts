import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './apps/api/src/db/schema.ts',
  out: './apps/api/src/db/migrations',
  dbCredentials: { url: process.env.DATABASE_URL ?? 'postgres://wallet:wallet@localhost:5439/wallet' },
  strict: true,
});
