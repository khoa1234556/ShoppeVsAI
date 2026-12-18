import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { FilesInterceptor } from '@nestjs/platform-express';
import { AuthenticatedRequest, SessionGuard } from '../auth/session.guard';
import { CheckoutService } from '../checkout/checkout.service';
import {
  AddShopStaffDto,
  CreateProductDto,
  CreateShipmentDto,
  ResolveReturnDto,
  UpdateStockDto
} from './shops.dto';
import { productMediaUploadOptions, StoredUpload, validateUploadedMedia } from './media-storage';
import { ShopOwnerGuard } from './shop-owner.guard';
import { ShopsService } from './shops.service';

@ApiTags('shops')
@Controller('shops')
@UseGuards(SessionGuard)
export class ShopsController {
  constructor(
    private readonly shops: ShopsService,
    private readonly checkout: CheckoutService
  ) {}

  @Get(':shopId/staff')
  @ApiOperation({ summary: 'Chủ cửa hàng xem nhân viên được cấp quyền' })
  listStaff(@Req() request: AuthenticatedRequest, @Param('shopId') shopId: string) {
    return this.shops.listStaff(request.user.sub, shopId);
  }

  @Post(':shopId/staff')
  @ApiOperation({ summary: 'Chủ cửa hàng cấp quyền cho tài khoản hiện có' })
  addStaff(
    @Req() request: AuthenticatedRequest,
    @Param('shopId') shopId: string,
    @Body() input: AddShopStaffDto
  ) {
    return this.shops.addStaff(request.user.sub, shopId, input);
  }

  @Delete(':shopId/staff/:membershipId')
  @ApiOperation({ summary: 'Chủ cửa hàng thu hồi quyền nhân viên' })
  removeStaff(
    @Req() request: AuthenticatedRequest,
    @Param('shopId') shopId: string,
    @Param('membershipId') membershipId: string
  ) {
    return this.shops.removeStaff(request.user.sub, shopId, membershipId);
  }

  @Post(':shopId/products')
  @ApiOperation({ summary: 'Chủ cửa hàng tạo sản phẩm và SKU đầu tiên' })
  createProduct(
    @Req() request: AuthenticatedRequest,
    @Param('shopId') shopId: string,
    @Body() input: CreateProductDto
  ) {
    return this.shops.createProduct(request.user.sub, shopId, input);
  }

  @Post(':shopId/media')
  @UseGuards(ShopOwnerGuard)
  @UseInterceptors(FilesInterceptor('files', 8, productMediaUploadOptions))
  @ApiOperation({ summary: 'Tải ảnh hoặc video sản phẩm lên cửa hàng' })
  async uploadProductMedia(
    @Req() request: AuthenticatedRequest,
    @Param('shopId') shopId: string,
    @UploadedFiles() files: StoredUpload[] | undefined
  ) {
    if (files?.length) await validateUploadedMedia(files);
    return this.shops.addProductMedia(request.user.sub, shopId, files);
  }

  @Patch(':shopId/products/:productId')
  @ApiOperation({ summary: 'Cập nhật thông tin sản phẩm và biến thể đầu tiên' })
  updateProduct(
    @Req() request: AuthenticatedRequest,
    @Param('shopId') shopId: string,
    @Param('productId') productId: string,
    @Body() input: CreateProductDto
  ) {
    return this.shops.updateProduct(request.user.sub, shopId, productId, input);
  }

  @Delete(':shopId/products/:productId')
  @ApiOperation({ summary: 'Xóa sản phẩm chưa bán hoặc ẩn sản phẩm đã có đơn hàng' })
  removeProduct(
    @Req() request: AuthenticatedRequest,
    @Param('shopId') shopId: string,
    @Param('productId') productId: string
  ) {
    return this.shops.removeProduct(request.user.sub, shopId, productId);
  }

  @Get(':shopId/products')
  @ApiOperation({ summary: 'Chủ shop xem sản phẩm và tồn kho hiện tại' })
  listProducts(@Req() request: AuthenticatedRequest, @Param('shopId') shopId: string) {
    return this.shops.listProducts(request.user.sub, shopId);
  }

  @Patch(':shopId/variants/:variantId/stock')
  @ApiOperation({ summary: 'Chủ shop cập nhật tồn kho một biến thể thuộc shop' })
  updateStock(
    @Req() request: AuthenticatedRequest,
    @Param('shopId') shopId: string,
    @Param('variantId') variantId: string,
    @Body() input: UpdateStockDto
  ) {
    return this.shops.updateStock(request.user.sub, shopId, variantId, input);
  }

  @Get(':shopId/orders')
  @ApiOperation({ summary: 'Danh sách đơn con thuộc cửa hàng hiện tại' })
  listOrders(@Req() request: AuthenticatedRequest, @Param('shopId') shopId: string) {
    return this.checkout.getShopOrders(request.user.sub, shopId);
  }

  @Post(':shopId/orders/:shopOrderId/confirm')
  @ApiOperation({ summary: 'Chủ cửa hàng xác nhận đơn mới' })
  confirmOrder(
    @Req() request: AuthenticatedRequest,
    @Param('shopId') shopId: string,
    @Param('shopOrderId') shopOrderId: string
  ) {
    return this.checkout.confirmShopOrder(request.user.sub, shopId, shopOrderId);
  }

  @Post(':shopId/orders/:shopOrderId/pack')
  @ApiOperation({ summary: 'Nhân viên đóng gói đơn đã xác nhận' })
  packOrder(
    @Req() request: AuthenticatedRequest,
    @Param('shopId') shopId: string,
    @Param('shopOrderId') shopOrderId: string
  ) {
    return this.checkout.packShopOrder(request.user.sub, shopId, shopOrderId);
  }

  @Post(':shopId/orders/:shopOrderId/shipment')
  @ApiOperation({ summary: 'Tạo vận đơn thủ công cho đơn đã đóng gói' })
  createShipment(
    @Req() request: AuthenticatedRequest,
    @Param('shopId') shopId: string,
    @Param('shopOrderId') shopOrderId: string,
    @Body() input: CreateShipmentDto
  ) {
    return this.checkout.createShipment(request.user.sub, shopId, shopOrderId, input);
  }

  @Post(':shopId/orders/:shopOrderId/deliver')
  @ApiOperation({ summary: 'Cập nhật vận đơn thành đã giao' })
  markDelivered(
    @Req() request: AuthenticatedRequest,
    @Param('shopId') shopId: string,
    @Param('shopOrderId') shopOrderId: string
  ) {
    return this.checkout.markShopOrderDelivered(request.user.sub, shopId, shopOrderId);
  }

  @Post(':shopId/orders/:shopOrderId/returns/:returnRequestId/approve')
  @ApiOperation({ summary: 'Duyệt yêu cầu hoàn hàng' })
  approveReturn(
    @Req() request: AuthenticatedRequest,
    @Param('shopId') shopId: string,
    @Param('shopOrderId') shopOrderId: string,
    @Param('returnRequestId') returnRequestId: string,
    @Body() input: ResolveReturnDto
  ) {
    return this.checkout.approveReturnRequest(
      request.user.sub,
      shopId,
      shopOrderId,
      returnRequestId,
      input
    );
  }

  @Post(':shopId/orders/:shopOrderId/returns/:returnRequestId/reject')
  @ApiOperation({ summary: 'Từ chối yêu cầu hoàn hàng' })
  rejectReturn(
    @Req() request: AuthenticatedRequest,
    @Param('shopId') shopId: string,
    @Param('shopOrderId') shopOrderId: string,
    @Param('returnRequestId') returnRequestId: string,
    @Body() input: ResolveReturnDto
  ) {
    return this.checkout.rejectReturnRequest(
      request.user.sub,
      shopId,
      shopOrderId,
      returnRequestId,
      input
    );
  }

  @Post(':shopId/orders/:shopOrderId/returns/:returnRequestId/complete')
  @ApiOperation({ summary: 'Xác nhận nhận lại hàng và hoàn tồn kho' })
  completeReturn(
    @Req() request: AuthenticatedRequest,
    @Param('shopId') shopId: string,
    @Param('shopOrderId') shopOrderId: string,
    @Param('returnRequestId') returnRequestId: string
  ) {
    return this.checkout.completeReturnRequest(
      request.user.sub,
      shopId,
      shopOrderId,
      returnRequestId
    );
  }
}
