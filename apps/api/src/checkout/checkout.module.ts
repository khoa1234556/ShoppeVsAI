import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SessionGuard } from '../auth/session.guard';
import { RealtimeModule } from '../realtime/realtime.module';
import { CheckoutController } from './checkout.controller';
import { CheckoutService } from './checkout.service';
import { CourierController, OrdersController } from './orders.controller';

@Module({
  imports: [AuthModule, RealtimeModule],
  controllers: [CheckoutController, OrdersController, CourierController],
  providers: [CheckoutService, SessionGuard],
  exports: [CheckoutService]
})
export class CheckoutModule {}
