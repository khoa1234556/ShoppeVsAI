import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest, SessionGuard } from '../auth/session.guard';
import { CreateShopReturnRequestDto } from './checkout.dto';
import { CheckoutService } from './checkout.service';

@ApiTags('orders')
@Controller('me/orders')
@UseGuards(SessionGuard)
export class OrdersController {
  constructor(private readonly checkout: CheckoutService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách đơn mua của người dùng đang đăng nhập' })
  listOrders(@Req() request: AuthenticatedRequest) {
    return this.checkout.getMyOrders(request.user.sub);
  }

  @Get(':orderId')
  @ApiOperation({ summary: 'Chi tiết đơn của người dùng đang đăng nhập' })
  getOrder(@Req() request: AuthenticatedRequest, @Param('orderId') orderId: string) {
    return this.checkout.getOrder(request.user.sub, orderId);
  }

  @Post(':orderId/shop-orders/:shopOrderId/returns')
  @ApiOperation({ summary: 'Khách tạo yêu cầu hoàn hàng cho đơn con đã giao' })
  createReturnRequest(
    @Req() request: AuthenticatedRequest,
    @Param('orderId') orderId: string,
    @Param('shopOrderId') shopOrderId: string,
    @Body() input: CreateShopReturnRequestDto
  ) {
    return this.checkout.createReturnRequest(request.user.sub, orderId, shopOrderId, input);
  }
}

@ApiTags('courier')
@Controller('courier')
@UseGuards(SessionGuard)
export class CourierController {
  constructor(private readonly checkout: CheckoutService) {}

  @Get('dashboard')
  @ApiOperation({ summary: 'Thống kê và danh sách vận đơn của nhân viên giao hàng' })
  dashboard(@Req() request: AuthenticatedRequest) {
    return this.checkout.courierDashboard(request.user.sub);
  }

  @Post('shipments/:shipmentId/deliver')
  @ApiOperation({ summary: 'Nhân viên giao hàng xác nhận vận đơn đã giao' })
  markDelivered(
    @Req() request: AuthenticatedRequest,
    @Param('shipmentId') shipmentId: string
  ) {
    return this.checkout.markCourierShipmentDelivered(request.user.sub, shipmentId);
  }
}
