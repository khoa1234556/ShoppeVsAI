import { Body, Controller, Headers, Post, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest, SessionGuard } from '../auth/session.guard';
import { CheckoutQuoteDto } from './checkout.dto';
import { CheckoutService } from './checkout.service';

@ApiTags('checkout')
@Controller('checkout')
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  @Post('quote')
  @ApiOperation({ summary: 'Kiểm tra tồn kho và tính báo giá COD theo cửa hàng' })
  @UseGuards(SessionGuard)
  quote(@Req() request: AuthenticatedRequest, @Body() input: CheckoutQuoteDto) {
    return this.checkout.quote(request.user.sub, input);
  }

  @Post('orders')
  @UseGuards(SessionGuard)
  @ApiOperation({ summary: 'Đặt đơn COD, giảm tồn kho trong transaction và hỗ trợ idempotency' })
  placeOrder(
    @Req() request: AuthenticatedRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() input: CheckoutQuoteDto
  ) {
    return this.checkout.createOrder(request.user.sub, idempotencyKey, input);
  }
}
