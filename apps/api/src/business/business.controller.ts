import {
  Body,
  BadRequestException,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { FilesInterceptor } from '@nestjs/platform-express';
import { AuthenticatedRequest, SessionGuard } from '../auth/session.guard';
import {
  AffiliateLinkDto,
  FinanceQueryDto,
  VoucherDto,
  VoucherPackageDto,
  VoucherPackagePurchaseDto,
  WorkspaceApplicationDecisionDto,
  WorkspaceApplicationDto,
  AdminProductUpdateDto
} from './business.dto';
import { BusinessService } from './business.service';
import { PlatformAdminGuard } from './platform-admin.guard';
import { CreateProductDto } from '../shops/shops.dto';
import { productMediaUploadOptions, StoredUpload, validateUploadedMedia } from '../shops/media-storage';

@ApiTags('business')
@Controller('voucher-packages')
export class VoucherPackagesController {
  constructor(private readonly business: BusinessService) {}

  @Get()
  @ApiOperation({ summary: 'Gói voucher đang được cung cấp cho cửa hàng' })
  list() {
    return this.business.listVoucherPackages();
  }
}

@ApiTags('admin')
@Controller('admin')
@UseGuards(SessionGuard, PlatformAdminGuard)
export class AdminBusinessController {
  constructor(private readonly business: BusinessService) {}

  @Get('dashboard')
  @ApiOperation({ summary: 'Thống kê tổng quan dành cho quản trị viên nền tảng' })
  dashboard() {
    return this.business.adminDashboardSummary();
  }

  @Get('applications')
  @ApiOperation({ summary: 'Danh sách yêu cầu đăng ký bán hàng và KOL' })
  applications(
    @Query('type') type?: 'SELLER' | 'KOL',
    @Query('status') status?: 'DRAFT' | 'PENDING' | 'NEEDS_CHANGES' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN'
  ) {
    return this.business.listWorkspaceApplications(type, status);
  }

  @Patch('applications/:applicationId/decision')
  @ApiOperation({ summary: 'Chấp thuận, từ chối hoặc yêu cầu bổ sung hồ sơ' })
  decideApplication(
    @Req() request: AuthenticatedRequest,
    @Param('applicationId') applicationId: string,
    @Body() input: WorkspaceApplicationDecisionDto
  ) {
    return this.business.decideWorkspaceApplication(request.user.sub, applicationId, input);
  }

  @Get('shops')
  @ApiOperation({ summary: 'Cửa hàng dùng để lọc và gán sản phẩm trong quản trị' })
  shops() {
    return this.business.listAdminShops();
  }

  @Get('products')
  @ApiOperation({ summary: 'Danh sách sản phẩm toàn sàn có tìm kiếm, lọc và phân trang' })
  products(
    @Query('q') search = '',
    @Query('shopId') shopId?: string,
    @Query('categoryId') categoryId?: string,
    @Query('status') status?: string,
    @Query('page') page = '1',
    @Query('pageSize') pageSize = '20'
  ) {
    return this.business.listAdminProducts(
      search,
      shopId,
      categoryId,
      status,
      Number(page) || 1,
      Number(pageSize) || 20
    );
  }

  @Post('shops/:shopId/products')
  @ApiOperation({ summary: 'Quản trị viên tạo sản phẩm cho một cửa hàng' })
  createProduct(@Param('shopId') shopId: string, @Body() input: CreateProductDto) {
    return this.business.createAdminProduct(shopId, input);
  }

  @Post('media')
  @UseInterceptors(FilesInterceptor('files', 8, productMediaUploadOptions))
  @ApiOperation({ summary: 'Quản trị viên tải media sản phẩm lên' })
  async uploadProductMedia(
    @UploadedFiles() files: StoredUpload[] | undefined
  ) {
    if (!files?.length) throw new BadRequestException('Chọn ít nhất một ảnh hoặc video.');
    await validateUploadedMedia(files);
    return files.map((file) => ({
      url: `/uploads/${file.filename}`,
      type: file.mimetype.startsWith('video/') ? 'VIDEO' : 'IMAGE'
    }));
  }

  @Patch('products/:productId')
  @ApiOperation({ summary: 'Quản trị viên sửa sản phẩm và biến thể được chọn' })
  updateProduct(
    @Param('productId') productId: string,
    @Body() input: AdminProductUpdateDto
  ) {
    return this.business.updateAdminProduct(productId, input);
  }

  @Delete('products/:productId')
  @ApiOperation({ summary: 'Xóa sản phẩm chưa giao dịch hoặc ẩn sản phẩm đã có đơn' })
  removeProduct(@Param('productId') productId: string) {
    return this.business.removeAdminProduct(productId);
  }

  @Post('vouchers')
  @ApiOperation({ summary: 'Quản trị viên phát hành voucher do sàn tài trợ' })
  createVoucher(@Body() input: VoucherDto) {
    return this.business.createPlatformVoucher(input);
  }

  @Post('voucher-packages')
  @ApiOperation({ summary: 'Tạo gói voucher bán cho cửa hàng' })
  createVoucherPackage(@Body() input: VoucherPackageDto) {
    return this.business.createVoucherPackage(input);
  }

  @Post('voucher-package-purchases/:purchaseId/confirm')
  @ApiOperation({ summary: 'Xác nhận thanh toán gói và cấp ngân sách đúng một lần' })
  confirmVoucherPackagePurchase(@Param('purchaseId') purchaseId: string) {
    return this.business.confirmVoucherPackagePurchase(purchaseId);
  }

  @Get('voucher-package-purchases/pending')
  @ApiOperation({ summary: 'Giao dịch mua gói đang chờ xác nhận thanh toán' })
  pendingVoucherPackagePurchases() {
    return this.business.listPendingVoucherPackagePurchases();
  }

  @Get('affiliates/pending')
  @ApiOperation({ summary: 'Hồ sơ KOL đang chờ duyệt' })
  pendingAffiliates() {
    return this.business.listPendingAffiliates();
  }

  @Get('affiliate-commissions/payable')
  @ApiOperation({ summary: 'Hoa hồng KOL đang chờ thanh toán' })
  payableAffiliateCommissions() {
    return this.business.listPayableAffiliateCommissions();
  }

  @Patch('affiliates/:userId/approve')
  @ApiOperation({ summary: 'Duyệt hồ sơ KOL' })
  approveAffiliate(@Param('userId') userId: string) {
    return this.business.approveAffiliate(userId);
  }

  @Post('affiliate-commissions/:commissionId/pay')
  @ApiOperation({ summary: 'Ghi nhận thanh toán một khoản hoa hồng khả dụng' })
  payAffiliateCommission(@Param('commissionId') commissionId: string) {
    return this.business.payAffiliateCommission(commissionId);
  }

  @Get('reports/financial-summary')
  @ApiOperation({ summary: 'Báo cáo sổ cái và kết quả tài chính của sàn' })
  financialSummary(@Query() query: FinanceQueryDto) {
    return this.business.financialSummary(query);
  }
}

@ApiTags('affiliate')
@Controller('affiliate')
@UseGuards(SessionGuard)
export class AffiliateController {
  constructor(private readonly business: BusinessService) {}

  @Get('profile')
  @ApiOperation({ summary: 'Hồ sơ tiếp thị liên kết hiện tại' })
  getProfile(@Req() request: AuthenticatedRequest) {
    return this.business.getAffiliateProfile(request.user.sub);
  }

  @Get('dashboard')
  @ApiOperation({ summary: 'Thống kê doanh số và hoa hồng của KOL hiện tại' })
  dashboard(@Req() request: AuthenticatedRequest) {
    return this.business.affiliateDashboardSummary(request.user.sub);
  }

  @Post('links')
  @ApiOperation({ summary: 'Tạo link tiếp thị cho một sản phẩm' })
  createLink(@Req() request: AuthenticatedRequest, @Body() input: AffiliateLinkDto) {
    return this.business.createAffiliateLink(request.user.sub, input);
  }

  @Get('links')
  @ApiOperation({ summary: 'Link và lượt nhấp thuộc KOL hiện tại' })
  listLinks(@Req() request: AuthenticatedRequest) {
    return this.business.listAffiliateLinks(request.user.sub);
  }

  @Get('commissions')
  @ApiOperation({ summary: 'Hoa hồng thuộc KOL hiện tại' })
  listCommissions(@Req() request: AuthenticatedRequest) {
    return this.business.listAffiliateCommissions(request.user.sub);
  }
}

@ApiTags('affiliate')
@Controller('affiliate/links')
export class AffiliateClicksController {
  constructor(private readonly business: BusinessService) {}

  @Get(':trackingCode')
  @ApiOperation({ summary: 'Ghi nhận lượt nhấp hợp lệ và trả sản phẩm đích' })
  track(@Param('trackingCode') trackingCode: string) {
    return this.business.trackAffiliateClick(trackingCode);
  }
}

@ApiTags('applications')
@Controller('me/applications')
@UseGuards(SessionGuard)
export class WorkspaceApplicationsController {
  constructor(private readonly business: BusinessService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách yêu cầu đăng ký của tài khoản hiện tại' })
  list(@Req() request: AuthenticatedRequest) {
    return this.business.listMyApplications(request.user.sub);
  }

  @Post()
  @ApiOperation({ summary: 'Gửi hoặc bổ sung yêu cầu đăng ký bán hàng/KOL' })
  submit(@Req() request: AuthenticatedRequest, @Body() input: WorkspaceApplicationDto) {
    return this.business.submitWorkspaceApplication(request.user.sub, input);
  }

  @Delete(':applicationId')
  @ApiOperation({ summary: 'Rút yêu cầu đăng ký đang chờ duyệt' })
  withdraw(
    @Req() request: AuthenticatedRequest,
    @Param('applicationId') applicationId: string
  ) {
    return this.business.withdrawWorkspaceApplication(request.user.sub, applicationId);
  }
}

@ApiTags('shops')
@Controller('shops/:shopId')
@UseGuards(SessionGuard)
export class ShopBusinessController {
  constructor(private readonly business: BusinessService) {}

  @Get('dashboard')
  @ApiOperation({ summary: 'Thống kê kinh doanh của cửa hàng hiện tại' })
  dashboard(@Req() request: AuthenticatedRequest, @Param('shopId') shopId: string) {
    return this.business.shopDashboardSummary(request.user.sub, shopId);
  }

  @Post('voucher-package-purchases')
  @ApiOperation({ summary: 'Tạo yêu cầu mua gói voucher cho cửa hàng' })
  purchasePackage(
    @Req() request: AuthenticatedRequest,
    @Param('shopId') shopId: string,
    @Body() input: VoucherPackagePurchaseDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined
  ) {
    return this.business.purchaseVoucherPackage(request.user.sub, shopId, input, idempotencyKey);
  }

  @Post('vouchers')
  @ApiOperation({ summary: 'Phát hành voucher do cửa hàng tài trợ từ số dư gói' })
  createVoucher(
    @Req() request: AuthenticatedRequest,
    @Param('shopId') shopId: string,
    @Body() input: VoucherDto
  ) {
    return this.business.createShopVoucher(request.user.sub, shopId, input);
  }

  @Get('voucher-balance')
  @ApiOperation({ summary: 'Số lượt và ngân sách voucher còn lại của cửa hàng' })
  voucherBalance(@Req() request: AuthenticatedRequest, @Param('shopId') shopId: string) {
    return this.business.shopVoucherBalance(request.user.sub, shopId);
  }

  @Get('vouchers')
  @ApiOperation({ summary: 'Danh sách voucher của cửa hàng' })
  listVouchers(@Req() request: AuthenticatedRequest, @Param('shopId') shopId: string) {
    return this.business.listShopVouchers(request.user.sub, shopId);
  }

  @Get('finance')
  @ApiOperation({ summary: 'Doanh số và khoản phải trả của cửa hàng từ sổ cái' })
  finance(
    @Req() request: AuthenticatedRequest,
    @Param('shopId') shopId: string,
    @Query() query: FinanceQueryDto
  ) {
    return this.business.shopFinancialSummary(request.user.sub, shopId, query);
  }
}
