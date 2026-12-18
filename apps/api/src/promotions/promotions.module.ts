import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SessionGuard } from '../auth/session.guard';
import { PlatformAdminGuard } from '../business/platform-admin.guard';
import { PromotionsService } from './promotions.service';
import { AdminPromotionEventsController, PublicPromotionEventsController } from './promotions.controller';

@Module({
  imports: [AuthModule],
  controllers: [PublicPromotionEventsController, AdminPromotionEventsController],
  providers: [PromotionsService, SessionGuard, PlatformAdminGuard]
})
export class PromotionsModule {}
