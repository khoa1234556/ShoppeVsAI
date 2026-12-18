import { Controller, Get, Param, Patch, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest, SessionGuard } from '../auth/session.guard';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@Controller('me/notifications')
@UseGuards(SessionGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách thông báo của người dùng đang đăng nhập' })
  list(@Req() request: AuthenticatedRequest) {
    return this.notifications.listForUser(request.user.sub);
  }

  @Patch(':notificationId/read')
  @ApiOperation({ summary: 'Đánh dấu một thông báo của người dùng là đã đọc' })
  markRead(
    @Req() request: AuthenticatedRequest,
    @Param('notificationId') notificationId: string
  ) {
    return this.notifications.markRead(request.user.sub, notificationId);
  }
}
