import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SessionGuard } from '../auth/session.guard';
import { PlatformAdminGuard } from '../business/platform-admin.guard';
import { CreatePromotionEventDto } from './promotions.dto';
import { PromotionsService } from './promotions.service';

@ApiTags('promotion-events')
@Controller('promotion-events')
export class PublicPromotionEventsController {
  constructor(private readonly promotions: PromotionsService) {}

  @Get()
  @ApiOperation({ summary: 'Sự kiện khuyến mãi đang diễn ra cùng sản phẩm và voucher khả dụng' })
  list() {
    return this.promotions.listPublic();
  }
}

@ApiTags('admin')
@Controller('admin/promotion-events')
@UseGuards(SessionGuard, PlatformAdminGuard)
export class AdminPromotionEventsController {
  constructor(private readonly promotions: PromotionsService) {}

  @Get('options')
  @ApiOperation({ summary: 'Danh sách cửa hàng, sản phẩm và voucher có thể gắn vào sự kiện' })
  options() {
    return this.promotions.options();
  }

  @Get()
  @ApiOperation({ summary: 'Danh sách sự kiện khuyến mãi đã tạo' })
  list() {
    return this.promotions.listAdmin();
  }

  @Post()
  @ApiOperation({ summary: 'Tạo sự kiện khuyến mãi theo thời gian' })
  create(@Body() input: CreatePromotionEventDto) {
    return this.promotions.create(input);
  }
}
