import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CheckoutModule } from '../checkout/checkout.module';
import { SessionGuard } from '../auth/session.guard';
import { ShopsController } from './shops.controller';
import { ShopOwnerGuard } from './shop-owner.guard';
import { ShopsService } from './shops.service';

@Module({
  imports: [AuthModule, CheckoutModule],
  controllers: [ShopsController],
  providers: [ShopsService, SessionGuard, ShopOwnerGuard]
})
export class ShopsModule {}
