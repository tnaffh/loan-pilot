import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { HealthModule } from './health/health.module';
import { ApplicationsModule } from './applications/applications.module';
import { TenantsModule } from './tenants/tenants.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { RolesModule } from './roles/roles.module';
import { BorrowersModule } from './borrowers/borrowers.module';
import { LoansModule } from './loans/loans.module';
import { PaymentsModule } from './payments/payments.module';
import { ExpensesModule } from './expenses/expenses.module';
import { InvestmentsModule } from './investments/investments.module';
import { IncomeModule } from './income/income.module';
import { StatsModule } from './stats/stats.module';
import { DocumentsModule } from './documents/documents.module';
import { SettingsModule } from './settings/settings.module';
import { AgreementsModule } from './agreements/agreements.module';
import { ReportsModule } from './reports/reports.module';
import { AiModule } from './ai/ai.module';
import { SitesModule } from './sites/sites.module';
import { PlatformModule } from './platform/platform.module';
import { PortalModule } from './portal/portal.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Limits are declared per route (@Throttle + ThrottlerGuard); nothing is global.
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 60 }]),
    // Daily jobs (monthly-renewal loans): see loans/renewals.cron.ts.
    ScheduleModule.forRoot(),
    PrismaModule,
    HealthModule,
    ApplicationsModule,
    TenantsModule,
    AuthModule,
    UsersModule,
    RolesModule,
    BorrowersModule,
    LoansModule,
    PaymentsModule,
    ExpensesModule,
    InvestmentsModule,
    IncomeModule,
    StatsModule,
    DocumentsModule,
    SettingsModule,
    AgreementsModule,
    ReportsModule,
    AiModule,
    SitesModule,
    PlatformModule,
    PortalModule,
  ],
})
export class AppModule {}
