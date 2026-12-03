import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import express, { type NextFunction, type Request, type Response } from 'express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { runCli } from './cli';
import { config } from './config';
import { DbService } from './db/db.service';
import { createApp } from './main.app';
import { VERSION_INFO } from './version.generated';

/** Short access log: method, path, status, time. Never bodies or amounts (NFR-SEC-3). */
function accessLog(log: Logger) {
  return (req: Request, res: Response, next: NextFunction) => {
    const t = Date.now();
    res.on('finish', () => {
      if (req.path === '/api/health' || req.path === '/api/sync/events') return;
      if (req.path.startsWith('/api/')) log.log(`${req.method} ${req.path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ':id').replace(/\/join\/[^/]+/, '/join/:token')} ${res.statusCode} ${Date.now() - t}ms`);
    });
    next();
  };
}

function serveWeb(app: NestExpressApplication) {
  const dist = config().WEB_DIST ?? join(__dirname, '..', 'web', 'browser');
  if (!existsSync(join(dist, 'index.html'))) return false;
  // Hashed assets can be cached for a year; index.html and the service worker never.
  app.use(express.static(dist, {
    index: false,
    setHeaders: (res, path) => {
      if (/\.[0-9a-z]{8,}\.(js|css|woff2?)$/i.test(path)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      else res.setHeader('Cache-Control', 'no-cache');
    },
  }));
  app.use((req: Request, res: Response, next: NextFunction) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api/')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(join(dist, 'index.html'));
  });
  return true;
}

async function bootstrap() {
  const log = new Logger('Wallet');
  const app = (await createApp()) as NestExpressApplication;
  app.use(accessLog(log));
  if (process.env.MIGRATE_ON_START !== 'false') await app.get(DbService).migrate();
  const web = serveWeb(app);
  app.enableShutdownHooks();
  const port = config().PORT;
  await app.listen(port);
  if (process.env.NX_READY_SIGNAL_SOCKET) {
    try {
      const load = new Function('s', 'return import(s)') as (s: string) => Promise<{ emitReadySignal(server: unknown): boolean }>;
      (await load('@nx/js/ready-signal')).emitReadySignal(app.getHttpServer());
    } catch {
      // @nx/js isn't installed
    }
  }
  log.log(`Wallet API v${VERSION_INFO.version} (${VERSION_INFO.sha}) on port ${port}${web ? ', serving the web app' : ''}`);
}

const cmd = process.argv[2];
if (cmd && !cmd.startsWith('-')) {
  runCli(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e) => {
      console.error((e as Error).message);
      process.exit(1);
    },
  );
} else {
  bootstrap();
}
