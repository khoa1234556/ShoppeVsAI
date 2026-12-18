import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { SessionGuard } from '../auth/session.guard';
import {
  AdminBusinessController,
  AffiliateClicksController,
  AffiliateController,
  ShopBusinessController,
  VoucherPackagesController,
  WorkspaceApplicationsController
} from './business.controller';
import { BusinessService } from './business.service';
import { PlatformAdminGuard } from './platform-admin.guard';

@Module({
  imports: [AuthModule, RealtimeModule],
  controllers: [
    VoucherPackagesController,
    AdminBusinessController,
    AffiliateController,
    AffiliateClicksController,
    ShopBusinessController,
    WorkspaceApplicationsController
  ],
  providers: [BusinessService, SessionGuard, PlatformAdminGuard],
  exports: [BusinessService]
})
export class BusinessModule {}
