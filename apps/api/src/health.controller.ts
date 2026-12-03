import { Controller, Get } from '@nestjs/common';
import type { HealthInfo } from '@wallet/shared';
import { Public } from './common/http';
import { DbService } from './db/db.service';
import { VERSION_INFO } from './version.generated';

@Controller()
export class HealthController {
  constructor(private readonly dbs: DbService) {}

  /** No sign-in and no household data (FR-VER-3). */
  @Public()
  @Get('health')
  async health(): Promise<HealthInfo> {
    let reachable: boolean;
    try {
      await this.dbs.pool.query('select 1');
      reachable = true;
    } catch {
      reachable = false;
    }
    const migrations = reachable ? await this.dbs.migrationState() : 'unknown';
    return { status: reachable && migrations === 'up-to-date' ? 'ok' : 'degraded', ...VERSION_INFO, db: { reachable, migrations } };
  }

  @Public()
  @Get('version')
  version() {
    return VERSION_INFO;
  }
}
