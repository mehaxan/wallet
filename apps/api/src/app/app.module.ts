import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthController, InviteController } from '../auth/auth.controller';
import { AuthGuard } from '../auth/auth.guard';
import { AuthService } from '../auth/auth.service';
import { SessionsService } from '../auth/sessions.service';
import { BackupController } from '../backup/backup.controller';
import { BackupService } from '../backup/backup.service';
import { AuditService } from '../common/audit.service';
import { EventsService } from '../common/events.service';
import { ErrorFilter } from '../common/http';
import { IdempotencyInterceptor } from '../common/idempotency.interceptor';
import { DbService } from '../db/db.service';
import { HealthController } from '../health.controller';
import { HouseholdController } from '../household/household.controller';
import { AccountsController } from '../ledger/accounts.controller';
import { CategoriesController, ItemsController } from '../ledger/categories.controller';
import { PlansController } from '../ledger/plans.controller';
import { RecurringService } from '../ledger/recurring.service';
import { TransactionsController } from '../ledger/transactions.controller';
import { TransactionsService } from '../ledger/transactions.service';
import { PushController } from '../push/push.controller';
import { PushService } from '../push/push.service';
import { ExportController } from '../reports/export.controller';
import { ReportsController } from '../reports/reports.controller';
import { ReportsService } from '../reports/reports.service';
import { SyncController } from '../sync/sync.controller';

@Module({
  imports: [ScheduleModule.forRoot()],
  controllers: [
    HealthController, AuthController, InviteController, HouseholdController, AccountsController, CategoriesController,
    ItemsController, TransactionsController, PlansController, SyncController, ReportsController, ExportController,
    PushController, BackupController,
  ],
  providers: [
    DbService, AuditService, EventsService, SessionsService, AuthService, TransactionsService, RecurringService,
    ReportsService, PushService, BackupService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
    { provide: APP_FILTER, useClass: ErrorFilter },
  ],
})
export class AppModule {}
