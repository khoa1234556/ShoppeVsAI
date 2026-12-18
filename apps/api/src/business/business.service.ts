import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import {
  AffiliateStatus,
  LedgerEntryStatus,
  LedgerPartyType,
  MembershipRole,
  ProductMediaType,
  ProductStatus,
  Prisma,
  PrismaClient,
  AffiliateCommissionStatus,
  NotificationType,
  ShopOrderStatus,
  ShipmentStatus,
  VoucherDiscountType,
  VoucherFundingSource,
  VoucherPackagePurchaseStatus,
  WorkspaceApplicationStatus,
  WorkspaceApplicationType
} from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { RealtimeGateway } from '../realtime/realtime.gateway';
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
import { CreateProductDto } from '../shops/shops.dto';

@Injectable()
export class BusinessService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly realtime?: RealtimeGateway
  ) {}

  async listMyApplications(userId: string) {
    return this.prisma.workspaceApplication.findMany({
      where: { userId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }]
    });
  }

  async submitWorkspaceApplication(userId: string, input: WorkspaceApplicationDto) {
    const payload = this.applicationPayload(input);
    const existing = await this.prisma.workspaceApplication.findFirst({
      where: {
        userId,
        type: input.type,
        status: { in: [WorkspaceApplicationStatus.PENDING, WorkspaceApplicationStatus.NEEDS_CHANGES] }
      },
      orderBy: { updatedAt: 'desc' }
    });
    if (existing?.status === WorkspaceApplicationStatus.PENDING) {
      throw new ConflictException('Đã có yêu cầu cùng loại đang chờ duyệt.');
    }
    if (existing) {
      return this.prisma.workspaceApplication.update({
        where: { id: existing.id },
        data: {
          payload,
          status: WorkspaceApplicationStatus.PENDING,
          activeKey: `${userId}:${input.type}`,
          reviewNote: null,
          reviewerId: null,
          reviewedAt: null,
          submittedAt: new Date()
        }
      });
    }
    try {
      return await this.prisma.workspaceApplication.create({
        data: {
          userId,
          type: input.type,
          payload,
          activeKey: `${userId}:${input.type}`
        }
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Đã có yêu cầu cùng loại đang chờ duyệt.');
      }
      throw error;
    }
  }

  async withdrawWorkspaceApplication(userId: string, applicationId: string) {
    const application = await this.prisma.workspaceApplication.findFirst({
      where: { id: applicationId, userId }
    });
    if (!application) throw new NotFoundException('Không tìm thấy yêu cầu của bạn.');
    if (
      application.status !== WorkspaceApplicationStatus.PENDING
      && application.status !== WorkspaceApplicationStatus.DRAFT
    ) {
      throw new ConflictException('Chỉ có thể rút yêu cầu đang chờ duyệt hoặc bản nháp.');
    }
    return this.prisma.workspaceApplication.update({
      where: { id: application.id },
      data: { status: WorkspaceApplicationStatus.WITHDRAWN, activeKey: null }
    });
  }

  async listWorkspaceApplications(
    type?: WorkspaceApplicationType,
    status?: WorkspaceApplicationStatus
  ) {
    if (type && !Object.values(WorkspaceApplicationType).includes(type)) {
      throw new ConflictException('Loại yêu cầu không hợp lệ.');
    }
    if (status && !Object.values(WorkspaceApplicationStatus).includes(status)) {
      throw new ConflictException('Trạng thái yêu cầu không hợp lệ.');
    }
    return this.prisma.workspaceApplication.findMany({
      where: {
        ...(type ? { type } : {}),
        ...(status ? { status } : {})
      },
      include: {
        user: { select: { id: true, fullName: true, email: true } },
        reviewer: { select: { id: true, fullName: true, email: true } }
      },
      orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }]
    });
  }

  async decideWorkspaceApplication(
    reviewerId: string,
    applicationId: string,
    input: WorkspaceApplicationDecisionDto
  ) {
    if (
      input.status !== WorkspaceApplicationStatus.APPROVED
      && input.status !== WorkspaceApplicationStatus.REJECTED
      && input.status !== WorkspaceApplicationStatus.NEEDS_CHANGES
    ) {
      throw new ConflictException('Quyết định phải là chấp thuận, từ chối hoặc yêu cầu bổ sung.');
    }
    const reviewNote = input.reviewNote?.trim() ?? '';
    if (input.status !== WorkspaceApplicationStatus.APPROVED && !reviewNote) {
      throw new ConflictException('Cần ghi lý do khi từ chối hoặc yêu cầu bổ sung hồ sơ.');
    }

    const result = await this.prisma.$transaction(async (transaction) => {
      const application = await transaction.workspaceApplication.findUnique({
        where: { id: applicationId },
        include: { user: { select: { id: true, fullName: true } } }
      });
      if (!application) throw new NotFoundException('Không tìm thấy yêu cầu đăng ký.');
      if (application.status === WorkspaceApplicationStatus.APPROVED) return { application, notification: null };
      if (
        application.status !== WorkspaceApplicationStatus.PENDING
        && application.status !== WorkspaceApplicationStatus.NEEDS_CHANGES
      ) {
        throw new ConflictException('Yêu cầu này không còn ở trạng thái có thể duyệt.');
      }
      const claimed = await transaction.workspaceApplication.updateMany({
        where: {
          id: application.id,
          status: { in: [WorkspaceApplicationStatus.PENDING, WorkspaceApplicationStatus.NEEDS_CHANGES] }
        },
        data: {
          status: input.status,
          activeKey: input.status === WorkspaceApplicationStatus.NEEDS_CHANGES
            ? `${application.userId}:${application.type}`
            : null,
          reviewNote: reviewNote || null,
          reviewerId,
          reviewedAt: new Date()
        }
      });
      if (claimed.count !== 1) {
        const latest = await transaction.workspaceApplication.findUniqueOrThrow({
          where: { id: application.id },
          include: { user: { select: { id: true, fullName: true } } }
        });
        if (latest.status === WorkspaceApplicationStatus.APPROVED) return { application: latest, notification: null };
        throw new ConflictException('Yêu cầu vừa được xử lý bởi một quản trị viên khác.');
      }

      let workspaceId: string | null = null;
      if (input.status === WorkspaceApplicationStatus.APPROVED) {
        if (application.type === WorkspaceApplicationType.SELLER) {
          const payload = this.asApplicationPayload(application.payload);
          const baseSlug = this.slugify(payload.shopName ?? application.user.fullName) || 'shop';
          const shop = await transaction.shop.create({
            data: {
              name: payload.shopName ?? `${application.user.fullName} Store`,
              slug: `${baseSlug}-${randomBytes(4).toString('hex')}`,
              status: 'APPROVED',
              memberships: { create: { userId: application.userId, role: 'OWNER' } }
            }
          });
          workspaceId = shop.id;
        } else {
          await transaction.affiliateProfile.upsert({
            where: { userId: application.userId },
            create: { userId: application.userId, status: 'APPROVED' },
            update: { status: 'APPROVED' }
          });
        }
      }

      const updated = await transaction.workspaceApplication.update({
        where: { id: application.id },
        data: { workspaceId },
        include: { user: { select: { id: true, fullName: true } } }
      });
      const notification = await transaction.userNotification.create({
        data: {
          userId: application.userId,
          type: NotificationType.APPLICATION_STATUS,
          title: this.applicationNotificationTitle(input.status),
          body: input.status === WorkspaceApplicationStatus.APPROVED
            ? `Yêu cầu ${this.applicationTypeLabel(application.type)} đã được chấp thuận.`
            : `Yêu cầu ${this.applicationTypeLabel(application.type)}: ${reviewNote}`,
          orderId: null
        }
      });
      return { application: updated, notification };
    });
    if (result.notification) this.realtime?.publishNotification(result.application.userId, result.notification);
    return result.application;
  }

  private applicationPayload(input: WorkspaceApplicationDto): Record<string, string> {
    const payload = {
      shopName: input.shopName?.trim() ?? '',
      contactPhone: input.contactPhone?.trim() ?? '',
      introduction: input.introduction?.trim() ?? '',
      channelUrl: input.channelUrl?.trim() ?? ''
    };
    if (input.type === WorkspaceApplicationType.SELLER && (!payload.shopName || !payload.contactPhone)) {
      throw new ConflictException('Hồ sơ bán hàng cần tên cửa hàng và số điện thoại liên hệ.');
    }
    if (input.type === WorkspaceApplicationType.KOL && (!payload.introduction || !payload.channelUrl)) {
      throw new ConflictException('Hồ sơ KOL cần phần giới thiệu và liên kết kênh.');
    }
    return payload;
  }

  private asApplicationPayload(payload: unknown): Record<string, string> {
    if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return {};
    return payload as Record<string, string>;
  }

  private applicationTypeLabel(type: WorkspaceApplicationType) {
    return type === WorkspaceApplicationType.SELLER ? 'đăng ký bán hàng' : 'đăng ký làm KOL';
  }

  private applicationNotificationTitle(status: WorkspaceApplicationStatus) {
    if (status === WorkspaceApplicationStatus.APPROVED) return 'Yêu cầu đăng ký đã được chấp thuận';
    if (status === WorkspaceApplicationStatus.NEEDS_CHANGES) return 'Yêu cầu đăng ký cần bổ sung';
    return 'Yêu cầu đăng ký chưa được chấp thuận';
  }

  private slugify(value: string) {
    return value.normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 170);
  }

  listAdminShops() {
    return this.prisma.shop.findMany({
      select: { id: true, name: true, status: true },
      orderBy: { name: 'asc' }
    });
  }

  async listAdminProducts(
    search = '',
    shopId?: string,
    categoryId?: string,
    status?: string,
    page = 1,
    pageSize = 20
  ) {
    if (status && !Object.values(ProductStatus).includes(status as ProductStatus)) {
      throw new ConflictException('Trạng thái sản phẩm không hợp lệ.');
    }
    const safePage = Math.max(1, Math.min(100000, Math.floor(page)));
    const safePageSize = Math.max(1, Math.min(100, Math.floor(pageSize)));
    const query = search.trim();
    const where: Prisma.ProductWhereInput = {
      ...(shopId ? { shopId } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(status ? { status: status as ProductStatus } : {}),
      ...(query ? {
        OR: [
          { name: { contains: query } },
          { variants: { some: { sku: { contains: query } } } }
        ]
      } : {})
    };
    const [items, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: {
          shop: { select: { id: true, name: true } },
          category: { select: { id: true, name: true } },
          variants: { select: { id: true, sku: true, name: true, priceVnd: true, stockQuantity: true } },
          media: { orderBy: { position: 'asc' } }
        },
        orderBy: { updatedAt: 'desc' },
        skip: (safePage - 1) * safePageSize,
        take: safePageSize
      }),
      this.prisma.product.count({ where })
    ]);
    return { items, total, page: safePage, pageSize: safePageSize };
  }

  async createAdminProduct(shopId: string, input: CreateProductDto) {
    const shop = await this.prisma.shop.findUnique({ where: { id: shopId }, select: { id: true } });
    if (!shop) throw new NotFoundException('Không tìm thấy cửa hàng.');
    if (input.categoryId) {
      const category = await this.prisma.category.findUnique({ where: { id: input.categoryId } });
      if (!category) throw new NotFoundException('Không tìm thấy danh mục.');
    }
    const slug = `${this.slugify(`${input.name}-${input.sku}`).slice(0, 170)}-${randomBytes(3).toString('hex')}`;
    try {
      return await this.prisma.product.create({
        data: {
          shopId,
          categoryId: input.categoryId ?? null,
          name: input.name.trim(),
          slug,
          description: input.description.trim(),
          brand: input.brand?.trim() || null,
          status: ProductStatus.ACTIVE,
          variants: {
            create: {
              sku: input.sku.trim().toUpperCase(),
              name: input.variantName?.trim() || 'Mặc định',
              attributes: {},
              priceVnd: input.priceVnd,
              stockQuantity: input.stockQuantity
            }
          },
          media: {
            create: (input.mediaUrls ?? []).map((url, position) => ({
              url,
              type: /\.(mp4|webm)$/i.test(url) ? ProductMediaType.VIDEO : ProductMediaType.IMAGE,
              position
            }))
          }
        },
        include: { shop: { select: { id: true, name: true } }, variants: true, media: true }
      });
    } catch (error) {
      this.rethrowVoucherConflict(error, 'SKU sản phẩm đã tồn tại.');
    }
  }

  async updateAdminProduct(productId: string, input: AdminProductUpdateDto) {
    if (input.categoryId) {
      const category = await this.prisma.category.findUnique({ where: { id: input.categoryId } });
      if (!category) throw new NotFoundException('Không tìm thấy danh mục.');
    }
    const variant = await this.prisma.productVariant.findFirst({
      where: { id: input.variantId, productId },
      select: { id: true }
    });
    if (!variant) throw new NotFoundException('Biến thể không thuộc sản phẩm đang sửa.');
    const product = await this.prisma.product.findUnique({ where: { id: productId }, select: { status: true } });
    if (!product) throw new NotFoundException('Không tìm thấy sản phẩm.');
    const slug = `${this.slugify(`${input.name}-${input.sku}`).slice(0, 170)}-${randomBytes(3).toString('hex')}`;
    try {
      return await this.prisma.$transaction(async (transaction) => {
        await transaction.product.update({
          where: { id: productId },
          data: {
            categoryId: input.categoryId ?? null,
            name: input.name.trim(),
            slug,
            description: input.description.trim(),
            brand: input.brand?.trim() || null,
            status: input.status ?? product.status,
            variants: {
              update: {
                where: { id: variant.id },
                data: {
                  sku: input.sku.trim().toUpperCase(),
                  name: input.variantName?.trim() || 'Mặc định',
                  priceVnd: input.priceVnd,
                  stockQuantity: input.stockQuantity
                }
              }
            },
            media: {
              deleteMany: {},
              create: (input.mediaUrls ?? []).map((url, position) => ({
                url,
                type: /\.(mp4|webm)$/i.test(url) ? ProductMediaType.VIDEO : ProductMediaType.IMAGE,
                position
              }))
            }
          }
        });
        return transaction.product.findUniqueOrThrow({
          where: { id: productId },
          include: {
            shop: { select: { id: true, name: true } },
            category: { select: { id: true, name: true } },
            variants: true,
            media: { orderBy: { position: 'asc' } }
          }
        });
      });
    } catch (error) {
      this.rethrowVoucherConflict(error, 'SKU sản phẩm đã tồn tại.');
    }
  }

  async removeAdminProduct(productId: string) {
    const product = await this.prisma.product.findUnique({ where: { id: productId }, select: { id: true } });
    if (!product) throw new NotFoundException('Không tìm thấy sản phẩm.');
    const hasOrders = await this.prisma.orderItem.count({ where: { productId } });
    if (hasOrders > 0) {
      await this.prisma.product.update({
        where: { id: productId },
        data: { status: ProductStatus.HIDDEN }
      });
      return { success: true, archived: true };
    }
    await this.prisma.product.delete({ where: { id: productId } });
    return { success: true, archived: false };
  }

  createPlatformVoucher(input: VoucherDto) {
    return this.createVoucher({
      ...this.toVoucherData(input),
      fundingSource: VoucherFundingSource.PLATFORM
    });
  }

  createVoucherPackage(input: VoucherPackageDto) {
    return this.prisma.voucherPackage.create({ data: input });
  }

  listVoucherPackages() {
    return this.prisma.voucherPackage.findMany({
      where: { isActive: true },
      orderBy: { purchasePriceVnd: 'asc' }
    });
  }

  async purchaseVoucherPackage(userId: string, shopId: string, input: VoucherPackagePurchaseDto, idempotencyKey: string | undefined) {
    await this.assertShopOwner(userId, shopId);
    if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 128) {
      throw new ConflictException('Gửi Idempotency-Key dài từ 8 đến 128 ký tự.');
    }
    const voucherPackage = await this.prisma.voucherPackage.findFirst({
      where: { id: input.packageId, isActive: true }
    });
    if (!voucherPackage) throw new NotFoundException('Không tìm thấy gói voucher đang bán.');

    const where = { shopId_idempotencyKey: { shopId, idempotencyKey } };
    const previous = await this.prisma.voucherPackagePurchase.findUnique({ where });
    if (previous && previous.packageId !== voucherPackage.id) {
      throw new ConflictException('Idempotency-Key đã được dùng cho một gói voucher khác.');
    }
    const purchase = await this.prisma.voucherPackagePurchase.upsert({
      where,
      update: {},
      create: { shopId, packageId: voucherPackage.id, idempotencyKey },
      include: { package: true }
    });
    if (purchase.packageId !== voucherPackage.id) {
      throw new ConflictException('Idempotency-Key đã được dùng cho một gói voucher khác.');
    }
    return purchase;
  }

  async confirmVoucherPackagePurchase(purchaseId: string) {
    return this.prisma.$transaction(async (transaction) => {
      const purchase = await transaction.voucherPackagePurchase.findUnique({
        where: { id: purchaseId },
        include: { package: true }
      });
      if (!purchase) throw new NotFoundException('Không tìm thấy giao dịch mua gói voucher.');
      if (purchase.status === VoucherPackagePurchaseStatus.PAID) return purchase;
      if (purchase.status !== VoucherPackagePurchaseStatus.PENDING) {
        throw new ConflictException('Giao dịch mua gói đã bị hủy.');
      }

      const markedPaid = await transaction.voucherPackagePurchase.updateMany({
        where: { id: purchase.id, status: VoucherPackagePurchaseStatus.PENDING },
        data: { status: VoucherPackagePurchaseStatus.PAID, confirmedAt: new Date() }
      });
      if (markedPaid.count !== 1) {
        const latest = await transaction.voucherPackagePurchase.findUniqueOrThrow({ where: { id: purchase.id } });
        if (latest.status === VoucherPackagePurchaseStatus.PAID) return latest;
        throw new ConflictException('Trạng thái giao dịch mua gói vừa thay đổi.');
      }

      await transaction.voucherWallet.upsert({
        where: { shopId: purchase.shopId },
        create: {
          shopId: purchase.shopId,
          remainingUses: purchase.package.voucherUses,
          remainingBudgetVnd: purchase.package.discountBudgetVnd
        },
        update: {
          remainingUses: { increment: purchase.package.voucherUses },
          remainingBudgetVnd: { increment: purchase.package.discountBudgetVnd }
        }
      });
      await transaction.ledgerEntry.create({
        data: {
          sourceKey: `voucher-package:${purchase.id}`,
          partyType: LedgerPartyType.PLATFORM,
          partyId: null,
          entryType: 'VOUCHER_PACKAGE_SALE',
          amountVnd: purchase.package.purchasePriceVnd,
          description: `Bán gói voucher ${purchase.package.name}`
        }
      });
      return transaction.voucherPackagePurchase.findUniqueOrThrow({
        where: { id: purchase.id },
        include: { package: true }
      });
    });
  }

  async createShopVoucher(userId: string, shopId: string, input: VoucherDto) {
    await this.assertShopOwner(userId, shopId);
    const start = new Date(input.startsAt);
    const end = new Date(input.endsAt);
    if (end <= start) throw new ConflictException('Ngày kết thúc phải sau ngày bắt đầu.');
    if (input.budgetVnd < input.maxUses) {
      throw new ConflictException('Ngân sách voucher phải đủ ít nhất một đồng cho mỗi lượt.');
    }

    return this.prisma.$transaction(async (transaction) => {
      const wallet = await transaction.voucherWallet.findUnique({ where: { shopId } });
      if (!wallet || wallet.remainingUses < input.maxUses || wallet.remainingBudgetVnd < input.budgetVnd) {
        throw new ConflictException('Số dư gói voucher không đủ lượt hoặc ngân sách.');
      }
      const reserved = await transaction.voucherWallet.updateMany({
        where: {
          shopId,
          remainingUses: { gte: input.maxUses },
          remainingBudgetVnd: { gte: input.budgetVnd }
        },
        data: {
          remainingUses: { decrement: input.maxUses },
          remainingBudgetVnd: { decrement: input.budgetVnd }
        }
      });
      if (reserved.count !== 1) throw new ConflictException('Số dư voucher vừa thay đổi.');

      try {
        return await transaction.voucher.create({
          data: {
          ...this.toVoucherData(input),
          fundingSource: VoucherFundingSource.SHOP,
          shopId
          }
        });
      } catch (error) {
        this.rethrowVoucherConflict(error);
      }
    });
  }

  async shopVoucherBalance(userId: string, shopId: string) {
    await this.assertShopOwner(userId, shopId);
    const wallet = await this.prisma.voucherWallet.findUnique({
      where: { shopId },
      select: { remainingUses: true, remainingBudgetVnd: true }
    });
    return wallet ?? { remainingUses: 0, remainingBudgetVnd: 0 };
  }

  async listShopVouchers(userId: string, shopId: string) {
    await this.assertShopOwner(userId, shopId);
    return this.prisma.voucher.findMany({
      where: { shopId },
      orderBy: { createdAt: 'desc' }
    });
  }

  getAffiliateProfile(userId: string) {
    return this.prisma.affiliateProfile.findUnique({ where: { userId } });
  }

  listPendingAffiliates() {
    return this.prisma.affiliateProfile.findMany({
      where: { status: AffiliateStatus.PENDING },
      include: { user: { select: { id: true, email: true, fullName: true } } },
      orderBy: { createdAt: 'asc' }
    });
  }

  listPendingVoucherPackagePurchases() {
    return this.prisma.voucherPackagePurchase.findMany({
      where: { status: VoucherPackagePurchaseStatus.PENDING },
      include: { package: true, shop: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'asc' }
    });
  }

  async listPayableAffiliateCommissions() {
    await this.prisma.affiliateCommission.updateMany({
      where: {
        status: 'PENDING',
        availableAt: { lte: new Date() },
        orderItem: { shopOrder: { is: { status: 'DELIVERED' } } }
      },
      data: { status: 'AVAILABLE' }
    });
    return this.prisma.affiliateCommission.findMany({
      where: { status: 'AVAILABLE' },
      include: {
        affiliate: { select: { id: true, email: true, fullName: true } },
        orderItem: { select: { productName: true } }
      },
      orderBy: { availableAt: 'asc' }
    });
  }

  async approveAffiliate(userId: string) {
    const profile = await this.prisma.affiliateProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Không tìm thấy hồ sơ KOL.');
    return this.prisma.affiliateProfile.update({
      where: { userId },
      data: { status: AffiliateStatus.APPROVED }
    });
  }

  async createAffiliateLink(userId: string, input: AffiliateLinkDto) {
    const profile = await this.prisma.affiliateProfile.findUnique({ where: { userId } });
    if (!profile || profile.status !== AffiliateStatus.APPROVED) {
      throw new ForbiddenException('Hồ sơ tiếp thị liên kết chưa được duyệt.');
    }
    const product = await this.prisma.product.findFirst({
      where: { id: input.productId, status: 'ACTIVE', shop: { is: { status: 'APPROVED' } } },
      select: { id: true }
    });
    if (!product) throw new NotFoundException('Không tìm thấy sản phẩm đang bán.');
    return this.prisma.affiliateLink.create({
      data: {
        affiliateUserId: userId,
        productId: product.id,
        trackingCode: randomBytes(6).toString('hex')
      },
      include: { product: { select: { id: true, name: true } } }
    });
  }

  async trackAffiliateClick(trackingCode: string) {
    const link = await this.prisma.affiliateLink.findFirst({
      where: {
        trackingCode,
        affiliate: { is: { affiliateProfile: { is: { status: AffiliateStatus.APPROVED } } } },
        product: { is: { status: 'ACTIVE', shop: { is: { status: 'APPROVED' } } } }
      },
      select: { id: true, trackingCode: true, productId: true }
    });
    if (!link) throw new NotFoundException('Liên kết tiếp thị không tồn tại hoặc sản phẩm đã ngừng bán.');
    await this.prisma.affiliateLink.update({
      where: { id: link.id },
      data: { clickCount: { increment: 1 } }
    });
    return { trackingCode: link.trackingCode, productId: link.productId };
  }

  async listAffiliateLinks(userId: string) {
    return this.prisma.affiliateLink.findMany({
      where: { affiliateUserId: userId },
      include: { product: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' }
    });
  }

  async listAffiliateCommissions(userId: string) {
    await this.releaseAffiliateCommissions(userId);
    return this.prisma.affiliateCommission.findMany({
      where: { affiliateUserId: userId },
      include: {
        link: { include: { product: { select: { id: true, name: true } } } },
        orderItem: { select: { productName: true, quantity: true, shopOrderId: true } }
      },
      orderBy: { createdAt: 'desc' }
    });
  }

  async affiliateDashboardSummary(userId: string) {
    await this.releaseAffiliateCommissions(userId);
    const [commissions, clicks] = await Promise.all([
      this.prisma.affiliateCommission.findMany({
        where: {
          affiliateUserId: userId,
          status: { not: AffiliateCommissionStatus.REVERSED }
        },
        select: {
          amountVnd: true,
          status: true,
          orderItem: {
            select: {
              lineTotalVnd: true,
              shopOrder: { select: { orderId: true } }
            }
          }
        }
      }),
      this.prisma.affiliateLink.aggregate({
        where: { affiliateUserId: userId },
        _sum: { clickCount: true }
      })
    ]);
    const sumCommissions = (statuses: AffiliateCommissionStatus[]) => commissions
      .filter((commission) => statuses.includes(commission.status))
      .reduce((total, commission) => total + commission.amountVnd, 0);
    return {
      salesVnd: commissions.reduce((total, commission) => total + commission.orderItem.lineTotalVnd, 0),
      incomeVnd: commissions.reduce((total, commission) => total + commission.amountVnd, 0),
      profitVnd: commissions.reduce((total, commission) => total + commission.amountVnd, 0),
      pendingVnd: sumCommissions([AffiliateCommissionStatus.PENDING]),
      availableVnd: sumCommissions([AffiliateCommissionStatus.AVAILABLE]),
      paidVnd: sumCommissions([AffiliateCommissionStatus.PAID]),
      orderCount: new Set(commissions.map((commission) => commission.orderItem.shopOrder.orderId)).size,
      clickCount: clicks._sum.clickCount ?? 0
    };
  }

  async payAffiliateCommission(commissionId: string) {
    return this.prisma.$transaction(async (transaction) => {
      const commission = await transaction.affiliateCommission.findUnique({ where: { id: commissionId } });
      if (!commission) throw new NotFoundException('Không tìm thấy khoản hoa hồng.');
      if (commission.status === 'PAID') return commission;
      if (commission.status !== 'AVAILABLE') {
        throw new ConflictException('Chỉ hoa hồng đã khả dụng mới được thanh toán.');
      }
      const updated = await transaction.affiliateCommission.updateMany({
        where: { id: commission.id, status: 'AVAILABLE' },
        data: { status: 'PAID', paidAt: new Date() }
      });
      if (updated.count !== 1) throw new ConflictException('Trạng thái hoa hồng vừa thay đổi.');
      await transaction.ledgerEntry.create({
        data: {
          sourceKey: `affiliate:${commission.id}:payout`,
          partyType: LedgerPartyType.AFFILIATE,
          partyId: commission.affiliateUserId,
          entryType: 'AFFILIATE_PAYOUT',
          amountVnd: -commission.amountVnd,
          description: 'Thanh toán hoa hồng tiếp thị liên kết'
        }
      });
      return transaction.affiliateCommission.findUniqueOrThrow({ where: { id: commission.id } });
    });
  }

  async financialSummary(query: FinanceQueryDto) {
    const where = {
      status: LedgerEntryStatus.POSTED,
      ...(query.from || query.to
        ? { createdAt: { ...(query.from ? { gte: new Date(query.from) } : {}), ...(query.to ? { lte: new Date(query.to) } : {}) } }
        : {})
    };
    const entries = await this.prisma.ledgerEntry.findMany({
      where,
      orderBy: { createdAt: 'desc' }
    });
    const sum = (type: string, partyType?: LedgerPartyType) => entries
      .filter((entry) => entry.entryType === type && (!partyType || entry.partyType === partyType))
      .reduce((total, entry) => total + entry.amountVnd, 0);
    const platformFeeVnd = sum('PLATFORM_FEE', LedgerPartyType.PLATFORM)
      + sum('PLATFORM_FEE_REVERSAL', LedgerPartyType.PLATFORM);
    const platformVoucherCostVnd = -(
      sum('PLATFORM_VOUCHER', LedgerPartyType.PLATFORM)
      + sum('PLATFORM_VOUCHER_REVERSAL', LedgerPartyType.PLATFORM)
    );
    const affiliateCostVnd = -(
      sum('AFFILIATE_COMMISSION', LedgerPartyType.PLATFORM)
      + sum('AFFILIATE_COMMISSION_REVERSAL', LedgerPartyType.PLATFORM)
    );
    const shippingMarginVnd = sum('SHIPPING_FEE_REVENUE', LedgerPartyType.PLATFORM)
      + sum('SHIPPING_FEE_REVENUE_REVERSAL', LedgerPartyType.PLATFORM)
      + sum('SHIPPING_COST', LedgerPartyType.PLATFORM);
    const packageRevenueVnd = sum('VOUCHER_PACKAGE_SALE', LedgerPartyType.PLATFORM);
    const netPlatformResultVnd = platformFeeVnd - platformVoucherCostVnd - affiliateCostVnd
      + shippingMarginVnd + packageRevenueVnd;
    return {
      from: query.from ?? null,
      to: query.to ?? null,
      platformFeeVnd,
      platformVoucherCostVnd,
      affiliateCostVnd,
      shippingMarginVnd,
      packageRevenueVnd,
      netPlatformResultVnd,
      entries
    };
  }

  async adminDashboardSummary() {
    const now = new Date();
    const [
      userCount,
      courierCount,
      shopCount,
      approvedShopCount,
      pendingShopCount,
      activeProductCount,
      orderCount,
      pendingOrderCount,
      inTransitShipmentCount,
      deliveredShipmentCount,
      pendingAffiliateCount,
      activeEventCount,
      sales,
      ledgerTotals,
      recentOrders
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { isCourier: true, isActive: true } }),
      this.prisma.shop.count(),
      this.prisma.shop.count({ where: { status: 'APPROVED' } }),
      this.prisma.shop.count({ where: { status: 'PENDING_REVIEW' } }),
      this.prisma.product.count({ where: { status: 'ACTIVE' } }),
      this.prisma.order.count(),
      this.prisma.shopOrder.count({ where: { status: ShopOrderStatus.PLACED } }),
      this.prisma.shipment.count({ where: { status: ShipmentStatus.IN_TRANSIT } }),
      this.prisma.shipment.count({ where: { status: ShipmentStatus.DELIVERED } }),
      this.prisma.affiliateProfile.count({ where: { status: AffiliateStatus.PENDING } }),
      this.prisma.promotionEvent.count({
        where: { startsAt: { lte: now }, endsAt: { gte: now }, isActive: true }
      }),
      this.prisma.shopOrder.aggregate({
        where: { status: { not: ShopOrderStatus.CANCELLED } },
        _sum: { subtotalVnd: true }
      }),
      this.prisma.ledgerEntry.groupBy({
        by: ['entryType'],
        where: { status: LedgerEntryStatus.POSTED, partyType: LedgerPartyType.PLATFORM },
        _sum: { amountVnd: true }
      }),
      this.prisma.shopOrder.findMany({
        take: 8,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          status: true,
          subtotalVnd: true,
          createdAt: true,
          shop: { select: { name: true } }
        }
      })
    ]);

    const entries = new Map(ledgerTotals.map((entry) => [entry.entryType, entry._sum.amountVnd ?? 0]));
    const sum = (...types: string[]) => types.reduce((total, type) => total + (entries.get(type) ?? 0), 0);
    const platformFeeVnd = sum('PLATFORM_FEE', 'PLATFORM_FEE_REVERSAL');
    const platformVoucherCostVnd = -sum('PLATFORM_VOUCHER', 'PLATFORM_VOUCHER_REVERSAL');
    const affiliateCostVnd = -sum('AFFILIATE_COMMISSION', 'AFFILIATE_COMMISSION_REVERSAL');
    const shippingMarginVnd = sum('SHIPPING_FEE_REVENUE', 'SHIPPING_FEE_REVENUE_REVERSAL', 'SHIPPING_COST');
    const packageRevenueVnd = sum('VOUCHER_PACKAGE_SALE');

    return {
      metrics: {
        userCount,
        courierCount,
        shopCount,
        approvedShopCount,
        pendingShopCount,
        activeProductCount,
        orderCount,
        pendingOrderCount,
        inTransitShipmentCount,
        deliveredShipmentCount,
        pendingAffiliateCount,
        activeEventCount,
        salesVnd: sales._sum.subtotalVnd ?? 0
      },
      finance: {
        platformFeeVnd,
        platformVoucherCostVnd,
        affiliateCostVnd,
        shippingMarginVnd,
        packageRevenueVnd,
        netPlatformResultVnd: platformFeeVnd - platformVoucherCostVnd - affiliateCostVnd
          + shippingMarginVnd + packageRevenueVnd
      },
      recentOrders
    };
  }

  async shopFinancialSummary(userId: string, shopId: string, query: FinanceQueryDto) {
    await this.assertShopOwner(userId, shopId);
    const entries = await this.prisma.ledgerEntry.findMany({
      where: {
        partyType: LedgerPartyType.SHOP,
        partyId: shopId,
        status: LedgerEntryStatus.POSTED,
        ...(query.from || query.to
          ? { createdAt: { ...(query.from ? { gte: new Date(query.from) } : {}), ...(query.to ? { lte: new Date(query.to) } : {}) } }
          : {})
      },
      orderBy: { createdAt: 'desc' }
    });
    const sumEntries = (...types: string[]) => entries
      .filter((entry) => types.includes(entry.entryType))
      .reduce((sum, entry) => sum + entry.amountVnd, 0);
    return {
      salesVnd: sumEntries('SHOP_SALE', 'SHOP_SALE_REVERSAL'),
      voucherCostVnd: -sumEntries('SHOP_VOUCHER', 'SHOP_VOUCHER_REVERSAL'),
      platformFeeVnd: -sumEntries('SHOP_PLATFORM_FEE', 'SHOP_PLATFORM_FEE_REVERSAL'),
      payableVnd: entries.reduce((sum, entry) => sum + entry.amountVnd, 0),
      entries
    };
  }

  async shopDashboardSummary(userId: string, shopId: string) {
    await this.assertShopOwner(userId, shopId);
    const [entries, orderCounts] = await Promise.all([
      this.prisma.ledgerEntry.findMany({
        where: {
          partyType: LedgerPartyType.SHOP,
          partyId: shopId,
          status: LedgerEntryStatus.POSTED
        },
        select: { entryType: true, amountVnd: true }
      }),
      this.prisma.shopOrder.groupBy({
        by: ['status'],
        where: { shopId },
        _count: { _all: true }
      })
    ]);
    const sumEntries = (...types: string[]) => entries
      .filter((entry) => types.includes(entry.entryType))
      .reduce((total, entry) => total + entry.amountVnd, 0);
    const payableVnd = entries.reduce((total, entry) => total + entry.amountVnd, 0);
    const counts = new Map(orderCounts.map((group) => [group.status, group._count._all]));
    return {
      salesVnd: sumEntries('SHOP_SALE', 'SHOP_SALE_REVERSAL'),
      voucherCostVnd: -sumEntries('SHOP_VOUCHER', 'SHOP_VOUCHER_REVERSAL'),
      platformFeeVnd: -sumEntries('SHOP_PLATFORM_FEE', 'SHOP_PLATFORM_FEE_REVERSAL'),
      payableVnd,
      profitEstimateVnd: payableVnd,
      orderCount: orderCounts.reduce((total, group) => total + group._count._all, 0),
      pendingOrderCount: counts.get(ShopOrderStatus.PLACED) ?? 0,
      inProgressOrderCount: (counts.get(ShopOrderStatus.CONFIRMED) ?? 0)
        + (counts.get(ShopOrderStatus.PACKED) ?? 0)
        + (counts.get(ShopOrderStatus.SHIPPED) ?? 0),
      deliveredOrderCount: counts.get(ShopOrderStatus.DELIVERED) ?? 0
    };
  }

  private toVoucherData(input: VoucherDto) {
    if (input.discountType === VoucherDiscountType.PERCENTAGE && input.discountValue > 10000) {
      throw new ConflictException('Tỷ lệ giảm tối đa là 100%.');
    }
    if (new Date(input.endsAt) <= new Date(input.startsAt)) throw new ConflictException('Ngày kết thúc phải sau ngày bắt đầu.');
    if (input.budgetVnd < input.maxUses) {
      throw new ConflictException('Ngân sách voucher phải đủ ít nhất một đồng cho mỗi lượt.');
    }
    return {
      code: input.code.toUpperCase(),
      name: input.name.trim(),
      discountType: input.discountType,
      discountValue: input.discountValue,
      maxDiscountVnd: input.maxDiscountVnd,
      minimumProductPriceVnd: input.minimumProductPriceVnd ?? 0,
      minimumSubtotalVnd: input.minimumSubtotalVnd ?? 0,
      maxUses: input.maxUses,
      maxUsesPerUser: input.maxUsesPerUser ?? 1,
      budgetVnd: input.budgetVnd,
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt)
    };
  }

  private async createVoucher(data: Prisma.VoucherCreateInput) {
    try {
      return await this.prisma.voucher.create({ data });
    } catch (error) {
      this.rethrowVoucherConflict(error);
    }
  }

  private rethrowVoucherConflict(error: unknown, message = 'Mã voucher đã tồn tại.'): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictException(message);
    }
    throw error;
  }

  private async assertShopOwner(userId: string, shopId: string) {
    const membership = await this.prisma.shopMembership.findUnique({
      where: { userId_shopId: { userId, shopId } },
      select: { role: true }
    });
    if (!membership) throw new NotFoundException('Không tìm thấy cửa hàng trong phạm vi tài khoản.');
    if (membership.role !== MembershipRole.OWNER) throw new ForbiddenException('Chỉ chủ cửa hàng được thao tác này.');
  }

  private async releaseAffiliateCommissions(userId: string) {
    const eligible = await this.prisma.affiliateCommission.findMany({
      where: {
        affiliateUserId: userId,
        status: 'PENDING',
        availableAt: { lte: new Date() },
        orderItem: { shopOrder: { is: { status: 'DELIVERED' } } }
      },
      select: { id: true }
    });
    for (const commission of eligible) {
      await this.prisma.affiliateCommission.updateMany({
        where: { id: commission.id, status: 'PENDING' },
        data: { status: 'AVAILABLE' }
      });
    }
  }
}
