import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { OwnerOnly } from '../common/http';
import { BackupService } from './backup.service';

@Controller('backup')
export class BackupController {
  constructor(private readonly backup: BackupService) {}

  @OwnerOnly()
  @Get()
  status() {
    return this.backup.status();
  }

  @OwnerOnly()
  @Post('run')
  @HttpCode(200)
  run() {
    return this.backup.run();
  }
}
