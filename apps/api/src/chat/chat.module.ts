import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SessionGuard } from '../auth/session.guard';
import { RealtimeModule } from '../realtime/realtime.module';
import { ChatController, ShopChatController } from './chat.controller';
import { ChatService } from './chat.service';

@Module({
  imports: [AuthModule, RealtimeModule],
  controllers: [ChatController, ShopChatController],
  providers: [ChatService, SessionGuard],
  exports: [ChatService]
})
export class ChatModule {}
