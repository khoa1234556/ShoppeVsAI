import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional
} from '@nestjs/common';
import {
  AffiliateCommissionStatus,
  LedgerEntryStatus,
  MembershipRole,
  Prisma,
  PrismaClient,
  LedgerPartyType,
  ShopOrderStatus,
  ShopReturnStatus,
  ShipmentStatus,
  VoucherDiscountType,
  VoucherFundingSource
} from '@prisma/client';
import { CheckoutLineDto, CheckoutQuoteDto, CreateShopReturnRequestDto } from './checkout.dto';
import { CreateShipmentDto, ResolveReturnDto } from '../shops/shops.dto';
import { NotificationsService } from '../notifications/notifications.service';

const SHIPPING_FEE_PER_SHOP_VND = 30000;
const MAX_ORDER_TOTAL_VND = 2000000000;

type CheckoutDatabase = PrismaClient | Prisma.TransactionClient;

interface ResolvedLine {
  variantId: string;
  productId: string;
  productName: string;
  variantName: string;
  sku: string;
  shopId: string;
  shopName: string;
  unitPriceVnd: number;
  quantity: number;
  stockQuantity: number;
  expectedUnitPriceVnd?: number;
  affiliateLinkId?: string;
}

@Injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaClient,
    @Optional() private readonly notifications?: NotificationsService
  ) {}

  async quote(userId: string, input: CheckoutQuoteDto) {
    const quote = await this.buildQuote(this.prisma, input, userId);
    const { resolvedLines: _resolvedLines, ...publicQuote } = quote;
    return publicQuote;
  }

  async createOrder(userId: string, idempotencyKey: string | undefined, input: CheckoutQuoteDto) {
    if (!idempotencyKey || idempotencyKey.length > 128 || idempotencyKey.length < 8) {
      throw new BadRequestException('Gửi Idempotency-Key dài từ 8 đến 128 ký tự.');
    }

    const previousOrder = await this.findByIdempotencyKey(userId, idempotencyKey);
    if (previousOrder) return previousOrder;

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const duplicate = await transaction.order.findUnique({
          where: { userId_idempotencyKey: { userId, idempotencyKey } },
          include: {
            shopOrders: {
              include: {
                shop: { select: { name: true } },
                items: true,
                shipment: true,
                returnRequest: true,
                voucherAllocations: { select: { discountVnd: true } }
              }
            }
          }
        });
        if (duplicate) return duplicate;

        const quote = await this.buildQuote(transaction, input, userId);
        if (!quote.canPlaceOrder) {
          throw new ConflictException('Tồn kho đã thay đổi. Hãy cập nhật giỏ hàng rồi báo giá lại.');
        }
        if (quote.items.some((item) => item.expectedUnitPriceVnd !== item.unitPriceVnd)) {
          throw new ConflictException('Giá sản phẩm đã thay đổi. Hãy xác nhận báo giá mới trước khi đặt.');
        }
        if (input.lines.some((line) => line.expectedUnitPriceVnd === undefined)) {
          throw new BadRequestException('Hãy lấy báo giá mới trước khi đặt hàng.');
        }

        const lineByVariant = new Map(input.lines.map((line) => [line.variantId, line]));
        for (const item of quote.items) {
          const requestedLine = lineByVariant.get(item.variantId);
          if (!requestedLine) throw new BadRequestException('Giỏ hàng không hợp lệ.');
          const updated = await transaction.productVariant.updateMany({
            where: {
              id: item.variantId,
              priceVnd: item.unitPriceVnd,
              stockQuantity: { gte: requestedLine.quantity }
            },
            data: { stockQuantity: { decrement: requestedLine.quantity } }
          });
          if (updated.count !== 1) {
            throw new ConflictException('Một sản phẩm vừa hết hàng. Hãy báo giá lại.');
          }
        }

        if (quote.voucher) {
          const reserved = await transaction.voucher.updateMany({
            where: {
              id: quote.voucher.id,
              isActive: true,
              startsAt: { lte: new Date() },
              endsAt: { gte: new Date() },
              usedCount: { lt: quote.voucher.maxUses },
              budgetUsedVnd: { lte: quote.voucher.budgetVnd - quote.discountVnd }
            },
            data: {
              usedCount: { increment: 1 },
              budgetUsedVnd: { increment: quote.discountVnd }
            }
          });
          if (reserved.count !== 1) throw new ConflictException('Voucher vừa hết lượt hoặc ngân sách.');
          const userRedemptions = await transaction.voucherRedemption.count({
            where: { voucherId: quote.voucher.id, userId }
          });
          if (userRedemptions >= quote.voucher.maxUsesPerUser) {
            throw new ConflictException('Bạn đã sử dụng hết lượt của voucher này.');
          }
        }

        const shopGroups = this.groupLines(quote.resolvedLines);
        const createdOrder = await transaction.order.create({
          data: {
            userId,
            idempotencyKey,
            recipientName: input.recipientName,
            recipientPhone: input.recipientPhone,
            addressLine: input.addressLine,
            province: input.province,
            subtotalVnd: quote.subtotalVnd,
            shippingFeeVnd: quote.shippingFeeVnd,
            discountVnd: quote.discountVnd,
            voucherCode: quote.voucher?.code,
            totalVnd: quote.totalVnd,
            shopOrders: {
              create: [...shopGroups.entries()].map(([shopId, lines]) => ({
                shopId,
                subtotalVnd: lines.reduce((sum, line) => sum + line.unitPriceVnd * line.quantity, 0),
                shippingFeeVnd: SHIPPING_FEE_PER_SHOP_VND,
                shopVoucherDiscountVnd: quote.allocations.find((allocation) => allocation.shopId === shopId)?.shopFundedVnd ?? 0,
                platformFeeVnd: Math.floor(
                  lines.reduce((sum, line) => sum + line.unitPriceVnd * line.quantity, 0)
                  * (quote.shopCommissionRates.get(shopId) ?? 1000) / 10000
                ),
                affiliateCommissionVnd: lines.reduce((sum, line) => {
                  if (!line.affiliateLinkId) return sum;
                  return sum + Math.floor(
                    line.unitPriceVnd * line.quantity
                    * (quote.affiliateCommissionRates.get(line.affiliateLinkId) ?? 0) / 10000
                  );
                }, 0),
                items: {
                  create: lines.map((line) => ({
                    productId: line.productId,
                    variantId: line.variantId,
                    productName: line.productName,
                    variantName: line.variantName,
                    sku: line.sku,
                    unitPriceVnd: line.unitPriceVnd,
                    quantity: line.quantity,
                    lineTotalVnd: line.unitPriceVnd * line.quantity,
                    affiliateLinkId: line.affiliateLinkId
                  }))
                }
              }))
            }
          },
          include: {
            shopOrders: {
              include: {
                shop: { select: { name: true } },
                items: true,
                shipment: true,
                returnRequest: true,
                voucherAllocations: { select: { discountVnd: true } }
              }
            }
          }
        });
        await this.recordCheckoutAccounting(transaction, createdOrder, quote, userId);
        return createdOrder;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const duplicate = await this.findByIdempotencyKey(userId, idempotencyKey);
        if (duplicate) return duplicate;
      }
      throw error;
    }
  }

  async getOrder(userId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: {
        id: orderId,
        OR: [
          { userId },
          {
            shopOrders: {
              some: {
                OR: [
                  { shop: { is: { memberships: { some: { userId } } } } },
                  { shipment: { is: { courierUserId: userId } } }
                ]
              }
            }
          }
        ]
      },
      include: {
        shopOrders: {
          where: {
            OR: [
              { order: { is: { userId } } },
              { shop: { is: { memberships: { some: { userId } } } } },
              { shipment: { is: { courierUserId: userId } } }
            ]
          },
          include: {
            shop: { select: { id: true, name: true } },
            items: true,
            shipment: true,
            returnRequest: true,
            voucherAllocations: { select: { discountVnd: true } }
          }
        }
      }
    });
    if (!order) throw new NotFoundException('Không tìm thấy đơn hàng.');
    return this.limitOrderTotalsToVisibleShops(order, userId);
  }

  async getMyOrders(userId: string) {
    const orders = await this.prisma.order.findMany({
      where: {
        OR: [
          { userId },
          {
            shopOrders: {
              some: {
                OR: [
                  { shop: { is: { memberships: { some: { userId } } } } },
                  { shipment: { is: { courierUserId: userId } } }
                ]
              }
            }
          }
        ]
      },
      include: {
        shopOrders: {
          where: {
            OR: [
              { order: { is: { userId } } },
              { shop: { is: { memberships: { some: { userId } } } } },
              { shipment: { is: { courierUserId: userId } } }
            ]
          },
          include: {
            shop: { select: { id: true, name: true } },
            items: true,
            shipment: true,
            returnRequest: true,
            voucherAllocations: { select: { discountVnd: true } }
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });
    return orders.map((order) => this.limitOrderTotalsToVisibleShops(order, userId));
  }

  async getShopOrders(userId: string, shopId: string) {
    await this.assertShopMembership(userId, shopId);
    return this.prisma.shopOrder.findMany({
      where: { shopId },
      include: {
        order: {
          select: {
            id: true,
            status: true,
            paymentMethod: true,
            paymentStatus: true,
            recipientName: true,
            recipientPhone: true,
            addressLine: true,
            province: true,
            createdAt: true
          }
        },
        items: true,
        shipment: true,
        returnRequest: true
      },
      orderBy: { createdAt: 'desc' }
    });
  }

  async courierDashboard(userId: string) {
    await this.assertCourier(userId);
    const [shipments, inTransitCount, deliveredCount] = await Promise.all([
      this.prisma.shipment.findMany({
        where: { courierUserId: userId },
        take: 50,
        orderBy: { updatedAt: 'desc' },
        include: {
          shopOrder: {
            select: {
              id: true,
              status: true,
              shop: { select: { id: true, name: true } },
              order: {
                select: {
                  id: true,
                  recipientName: true,
                  recipientPhone: true,
                  addressLine: true,
                  province: true
                }
              },
              items: { select: { productName: true, quantity: true } }
            }
          }
        }
      }),
      this.prisma.shipment.count({ where: { courierUserId: userId, status: ShipmentStatus.IN_TRANSIT } }),
      this.prisma.shipment.count({ where: { courierUserId: userId, status: ShipmentStatus.DELIVERED } })
    ]);
    return {
      assignedCount: inTransitCount + deliveredCount,
      inTransitCount,
      deliveredCount,
      shipments
    };
  }

  async markCourierShipmentDelivered(userId: string, shipmentId: string) {
    await this.assertCourier(userId);
    const shipment = await this.prisma.shipment.findFirst({
      where: { id: shipmentId, courierUserId: userId },
      select: { shopOrderId: true }
    });
    if (!shipment) throw new NotFoundException('Không tìm thấy vận đơn được giao cho tài khoản này.');
    return this.deliverShopOrder(shipment.shopOrderId, { courierUserId: userId });
  }

  async confirmShopOrder(userId: string, shopId: string, shopOrderId: string) {
    await this.assertShopMembership(userId, shopId, [MembershipRole.OWNER]);
    const order = await this.prisma.shopOrder.findFirst({
      where: { id: shopOrderId, shopId }
    });
    if (!order) throw new NotFoundException('Không tìm thấy đơn hàng của cửa hàng này.');
    if (order.status !== ShopOrderStatus.PLACED) {
      throw new ConflictException('Chỉ đơn mới đặt mới được xác nhận.');
    }
    const updated = await this.prisma.shopOrder.updateMany({
      where: { id: order.id, shopId, status: ShopOrderStatus.PLACED },
      data: { status: ShopOrderStatus.CONFIRMED }
    });
    if (updated.count !== 1) throw new ConflictException('Trạng thái đơn hàng vừa thay đổi.');
    const confirmedOrder = await this.prisma.shopOrder.findUniqueOrThrow({ where: { id: order.id } });
    await this.notifications?.notifyShopOrderStatus(confirmedOrder.id, ShopOrderStatus.CONFIRMED);
    return confirmedOrder;
  }

  async packShopOrder(userId: string, shopId: string, shopOrderId: string) {
    await this.assertShopMembership(userId, shopId, [MembershipRole.OWNER, MembershipRole.PACKER]);
    return this.transitionShopOrder(shopId, shopOrderId, ShopOrderStatus.CONFIRMED, ShopOrderStatus.PACKED);
  }

  async createShipment(
    userId: string,
    shopId: string,
    shopOrderId: string,
    input: CreateShipmentDto
  ) {
    await this.assertShopMembership(userId, shopId, [MembershipRole.OWNER, MembershipRole.PACKER]);
    if (input.carrier.trim().length < 2 || input.trackingNumber.trim().length < 2) {
      throw new BadRequestException('Đơn vị vận chuyển và mã vận đơn phải có ít nhất 2 ký tự.');
    }
    const courier = input.courierEmail
      ? await this.prisma.user.findUnique({
          where: { email: input.courierEmail.toLowerCase() },
          select: { id: true, isActive: true }
        })
      : null;
    if (input.courierEmail && (!courier || !courier.isActive)) {
      throw new NotFoundException('Không tìm thấy tài khoản nhân viên giao hàng đang hoạt động.');
    }
    const shipment = await this.prisma.$transaction(async (transaction) => {
      const order = await transaction.shopOrder.findFirst({
        where: { id: shopOrderId, shopId }
      });
      if (!order) throw new NotFoundException('Không tìm thấy đơn hàng của cửa hàng này.');
      if (order.status !== ShopOrderStatus.PACKED) {
        throw new ConflictException('Chỉ đơn đã đóng gói mới được tạo vận đơn.');
      }

      const updated = await transaction.shopOrder.updateMany({
        where: { id: shopOrderId, shopId, status: ShopOrderStatus.PACKED },
        data: { status: ShopOrderStatus.SHIPPED }
      });
      if (updated.count !== 1) throw new ConflictException('Trạng thái đơn hàng vừa thay đổi.');
      return transaction.shipment.create({
        data: {
          shopOrderId,
          carrier: input.carrier.trim(),
          trackingNumber: input.trackingNumber.trim(),
          courierUserId: courier?.id
        }
      });
    });
    await this.notifications?.notifyShopOrderStatus(shopOrderId, ShopOrderStatus.SHIPPED);
    return shipment;
  }

  async markShopOrderDelivered(userId: string, shopId: string, shopOrderId: string) {
    await this.assertShopMembership(userId, shopId, [MembershipRole.OWNER, MembershipRole.PACKER]);
    return this.deliverShopOrder(shopOrderId, { shopId });
  }

  private async deliverShopOrder(shopOrderId: string, scope: { shopId?: string; courierUserId?: string }) {
    const where = {
      id: shopOrderId,
      ...(scope.shopId ? { shopId: scope.shopId } : {}),
      ...(scope.courierUserId ? { shipment: { is: { courierUserId: scope.courierUserId } } } : {})
    };
    const shopOrder = await this.prisma.$transaction(async (transaction) => {
      const order = await transaction.shopOrder.findFirst({ where, include: { shipment: true } });
      if (!order) throw new NotFoundException('Không tìm thấy đơn hàng của cửa hàng này.');
      if (order.status !== ShopOrderStatus.SHIPPED || !order.shipment) {
        throw new ConflictException('Chỉ đơn đang vận chuyển có vận đơn mới được xác nhận đã giao.');
      }

      const updated = await transaction.shopOrder.updateMany({
        where: { ...where, status: ShopOrderStatus.SHIPPED },
        data: { status: ShopOrderStatus.DELIVERED }
      });
      if (updated.count !== 1) throw new ConflictException('Trạng thái đơn hàng vừa thay đổi.');
      await transaction.shipment.update({
        where: { id: order.shipment.id },
        data: { status: ShipmentStatus.DELIVERED }
      });
      return transaction.shopOrder.findUniqueOrThrow({
        where: { id: shopOrderId },
        include: { shipment: true }
      });
    });
    await this.notifications?.notifyShopOrderStatus(shopOrderId, ShopOrderStatus.DELIVERED);
    return shopOrder;
  }

  private async assertCourier(userId: string) {
    const courier = await this.prisma.user.findFirst({
      where: { id: userId, isCourier: true, isActive: true },
      select: { id: true }
    });
    if (!courier) throw new ForbiddenException('Chỉ nhân viên giao hàng được truy cập khu vực vận đơn.');
  }

  async createReturnRequest(
    userId: string,
    orderId: string,
    shopOrderId: string,
    input: CreateShopReturnRequestDto
  ) {
    const reason = input.reason.trim();
    if (reason.length < 5) throw new BadRequestException('Lý do hoàn hàng phải có ít nhất 5 ký tự.');
    const shopOrder = await this.prisma.shopOrder.findFirst({
      where: { id: shopOrderId, orderId, order: { is: { userId } } },
      include: { returnRequest: true }
    });
    if (!shopOrder) throw new NotFoundException('Không tìm thấy đơn hàng thuộc tài khoản này.');
    if (shopOrder.status !== ShopOrderStatus.DELIVERED) {
      throw new ConflictException('Chỉ đơn đã giao mới được yêu cầu hoàn hàng.');
    }
    if (shopOrder.returnRequest) {
      throw new ConflictException('Đơn hàng này đã có yêu cầu hoàn hàng.');
    }

    try {
      return await this.prisma.shopReturnRequest.create({
        data: { shopOrderId, reason }
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Đơn hàng này đã có yêu cầu hoàn hàng.');
      }
      throw error;
    }
  }

  async approveReturnRequest(
    userId: string,
    shopId: string,
    shopOrderId: string,
    returnRequestId: string,
    input: ResolveReturnDto
  ) {
    return this.resolveReturnRequest(
      userId,
      shopId,
      shopOrderId,
      returnRequestId,
      ShopReturnStatus.APPROVED,
      input
    );
  }

  async rejectReturnRequest(
    userId: string,
    shopId: string,
    shopOrderId: string,
    returnRequestId: string,
    input: ResolveReturnDto
  ) {
    return this.resolveReturnRequest(
      userId,
      shopId,
      shopOrderId,
      returnRequestId,
      ShopReturnStatus.REJECTED,
      input
    );
  }

  async completeReturnRequest(
    userId: string,
    shopId: string,
    shopOrderId: string,
    returnRequestId: string
  ) {
    await this.assertShopMembership(userId, shopId, [MembershipRole.OWNER, MembershipRole.CONSULTANT]);
    return this.prisma.$transaction(async (transaction) => {
      const request = await transaction.shopReturnRequest.findFirst({
        where: { id: returnRequestId, shopOrderId, shopOrder: { is: { shopId } } },
        include: { shopOrder: { include: { items: true } } }
      });
      if (!request) throw new NotFoundException('Không tìm thấy yêu cầu hoàn hàng của cửa hàng này.');
      if (request.status !== ShopReturnStatus.APPROVED) {
        throw new ConflictException('Chỉ yêu cầu đã duyệt mới được xác nhận đã nhận hàng hoàn.');
      }
      const updated = await transaction.shopReturnRequest.updateMany({
        where: { id: returnRequestId, status: ShopReturnStatus.APPROVED },
        data: { status: ShopReturnStatus.COMPLETED }
      });
      if (updated.count !== 1) throw new ConflictException('Trạng thái yêu cầu hoàn hàng vừa thay đổi.');

      for (const item of request.shopOrder.items) {
        await transaction.productVariant.update({
          where: { id: item.variantId },
          data: { stockQuantity: { increment: item.quantity } }
        });
        const commission = await transaction.affiliateCommission.findUnique({
          where: { orderItemId: item.id }
        });
        if (commission && commission.status !== AffiliateCommissionStatus.REVERSED) {
          await transaction.affiliateCommission.update({
            where: { id: commission.id },
            data: { status: AffiliateCommissionStatus.REVERSED }
          });
        }
      }
      const originalEntries = await transaction.ledgerEntry.findMany({
        where: { shopOrderId: request.shopOrderId, status: LedgerEntryStatus.POSTED }
      });
      if (originalEntries.length) {
        await transaction.ledgerEntry.updateMany({
          where: { id: { in: originalEntries.map((entry) => entry.id) }, status: LedgerEntryStatus.POSTED },
          data: { status: LedgerEntryStatus.REVERSED }
        });
        await transaction.ledgerEntry.createMany({
          data: originalEntries.map((entry) => ({
            sourceKey: `return:${request.id}:ledger:${entry.id}`,
            orderId: request.shopOrder.orderId,
            shopOrderId: request.shopOrderId,
            partyType: entry.partyType,
            partyId: entry.partyId,
            entryType: `${entry.entryType}_REVERSAL`,
            amountVnd: -entry.amountVnd,
            status: LedgerEntryStatus.POSTED,
            description: `Hoàn nhập: ${entry.description}`.slice(0, 300)
          }))
        });
      }
      return transaction.shopReturnRequest.findUniqueOrThrow({ where: { id: returnRequestId } });
    });
  }

  private async buildQuote(database: CheckoutDatabase, input: CheckoutQuoteDto, userId?: string) {
    const variantIds = input.lines.map((line) => line.variantId);
    if (new Set(variantIds).size !== variantIds.length) {
      throw new BadRequestException('Mỗi biến thể chỉ được xuất hiện một lần trong giỏ.');
    }

    const variants = await database.productVariant.findMany({
      where: { id: { in: variantIds } },
      include: {
        product: {
          include: { shop: { select: { id: true, name: true, status: true, commissionRateBps: true } } }
        }
      }
    });
    if (variants.length !== variantIds.length) {
      throw new NotFoundException('Một hoặc nhiều biến thể không còn tồn tại.');
    }

    const variantById = new Map(variants.map((variant) => [variant.id, variant]));
    const resolvedLines: ResolvedLine[] = input.lines.map((line) => {
      const variant = variantById.get(line.variantId);
      if (!variant) throw new NotFoundException('Không tìm thấy biến thể.');
      if (variant.product.status !== 'ACTIVE' || variant.product.shop.status !== 'APPROVED') {
        throw new ConflictException(`Sản phẩm "${variant.product.name}" không còn được bán.`);
      }
      return {
        variantId: variant.id,
        productId: variant.productId,
        productName: variant.product.name,
        variantName: variant.name,
        sku: variant.sku,
        shopId: variant.product.shop.id,
        shopName: variant.product.shop.name,
        unitPriceVnd: variant.priceVnd,
        quantity: line.quantity,
        stockQuantity: variant.stockQuantity,
        expectedUnitPriceVnd: line.expectedUnitPriceVnd
      };
    });

    const grouped = this.groupLines(resolvedLines);
    const items = resolvedLines.map((line) => ({
      variantId: line.variantId,
      productId: line.productId,
      productName: line.productName,
      variantName: line.variantName,
      sku: line.sku,
      shopId: line.shopId,
      shopName: line.shopName,
      unitPriceVnd: line.unitPriceVnd,
      expectedUnitPriceVnd: line.expectedUnitPriceVnd,
      quantity: line.quantity,
      subtotalVnd: line.unitPriceVnd * line.quantity,
      availableQuantity: line.stockQuantity,
      priceChanged: line.expectedUnitPriceVnd !== undefined
        && line.expectedUnitPriceVnd !== line.unitPriceVnd
    }));
    const shops = [...grouped.entries()].map(([shopId, lines]) => ({
      shopId,
      shopName: lines[0].shopName,
      subtotalVnd: lines.reduce((sum, line) => sum + line.unitPriceVnd * line.quantity, 0),
      shippingFeeVnd: SHIPPING_FEE_PER_SHOP_VND
    }));
    const subtotalVnd = items.reduce((sum, item) => sum + item.subtotalVnd, 0);
    const shippingFeeVnd = shops.reduce((sum, shop) => sum + shop.shippingFeeVnd, 0);
    if (subtotalVnd + shippingFeeVnd > MAX_ORDER_TOTAL_VND) {
      throw new BadRequestException('Tổng đơn vượt giới hạn hỗ trợ của phiên bản demo.');
    }
    let voucher: {
      id: string;
      code: string;
      fundingSource: VoucherFundingSource;
      shopId: string | null;
      discountType: VoucherDiscountType;
      discountValue: number;
      maxDiscountVnd: number | null;
      minimumProductPriceVnd: number;
      minimumSubtotalVnd: number;
      maxUses: number;
      maxUsesPerUser: number;
      budgetVnd: number;
      budgetUsedVnd: number;
      usedCount: number;
    } | null = null;
    const allocations: { shopId: string; discountVnd: number; platformFundedVnd: number; shopFundedVnd: number }[] = [];
    if (input.voucherCode) {
      if (!userId) throw new BadRequestException('Đăng nhập để áp dụng voucher.');
      voucher = await database.voucher.findFirst({
        where: {
          code: input.voucherCode.trim().toUpperCase(),
          isActive: true,
          startsAt: { lte: new Date() },
          endsAt: { gte: new Date() }
        }
      });
      if (!voucher) throw new NotFoundException('Voucher không tồn tại hoặc đã hết hạn.');
      if (voucher.fundingSource === VoucherFundingSource.SHOP
        && (!voucher.shopId || !grouped.has(voucher.shopId))) {
        throw new ConflictException('Voucher chỉ áp dụng cho sản phẩm của cửa hàng phát hành.');
      }
      if (voucher.usedCount >= voucher.maxUses || voucher.budgetUsedVnd >= voucher.budgetVnd) {
        throw new ConflictException('Voucher đã hết lượt hoặc ngân sách.');
      }
      const previousUsage = await database.voucherRedemption.count({
        where: { voucherId: voucher.id, userId }
      });
      if (previousUsage >= voucher.maxUsesPerUser) throw new ConflictException('Bạn đã sử dụng hết lượt của voucher này.');

      const eligibleByShop = new Map<string, number>();
      for (const line of resolvedLines) {
        if (voucher.shopId && voucher.shopId !== line.shopId) continue;
        if (line.unitPriceVnd < voucher.minimumProductPriceVnd) continue;
        eligibleByShop.set(line.shopId, (eligibleByShop.get(line.shopId) ?? 0) + line.unitPriceVnd * line.quantity);
      }
      const eligibleSubtotal = [...eligibleByShop.values()].reduce((sum, amount) => sum + amount, 0);
      if (eligibleSubtotal < voucher.minimumSubtotalVnd) {
        throw new ConflictException('Giá trị sản phẩm chưa đạt mức tối thiểu của voucher.');
      }
      const grossDiscount = voucher.discountType === VoucherDiscountType.PERCENTAGE
        ? Math.floor(eligibleSubtotal * voucher.discountValue / 10000)
        : voucher.discountValue;
      const discountVnd = Math.min(
        eligibleSubtotal,
        grossDiscount,
        voucher.maxDiscountVnd ?? Number.MAX_SAFE_INTEGER,
        voucher.budgetVnd - voucher.budgetUsedVnd
      );
      if (discountVnd <= 0) throw new ConflictException('Voucher không còn ngân sách giảm giá.');
      let remaining = discountVnd;
      const eligibleShops = [...eligibleByShop.entries()];
      let remainingEligible = eligibleSubtotal;
      eligibleShops.forEach(([shopId, amount], index) => {
        const allocated = index === eligibleShops.length - 1
          ? remaining
          : Math.floor(remaining * amount / remainingEligible);
        const actual = Math.min(amount, allocated);
        remaining -= actual;
        remainingEligible -= amount;
        allocations.push({
          shopId,
          discountVnd: actual,
          platformFundedVnd: voucher!.fundingSource === VoucherFundingSource.PLATFORM ? actual : 0,
          shopFundedVnd: voucher!.fundingSource === VoucherFundingSource.SHOP ? actual : 0
        });
      });
      if (remaining > 0 && allocations.length) {
        allocations[allocations.length - 1].discountVnd += remaining;
        if (voucher.fundingSource === VoucherFundingSource.PLATFORM) {
          allocations[allocations.length - 1].platformFundedVnd += remaining;
        } else {
          allocations[allocations.length - 1].shopFundedVnd += remaining;
        }
      }
    }

    const totalDiscountVnd = allocations.reduce((sum, allocation) => sum + allocation.discountVnd, 0);
    const totalVnd = subtotalVnd + shippingFeeVnd - totalDiscountVnd;
    if (totalVnd > MAX_ORDER_TOTAL_VND) {
      throw new BadRequestException('Tổng đơn vượt giới hạn hỗ trợ của phiên bản demo.');
    }

    const shopCommissionRates = new Map<string, number>();
    for (const shopId of grouped.keys()) {
      const shop = variants.find((variant) => variant.product.shop.id === shopId)?.product.shop;
      if (shop) shopCommissionRates.set(shopId, shop.commissionRateBps);
    }
    const affiliateCommissionRates = new Map<string, number>();
    if (input.trackingCode) {
      const link = await database.affiliateLink.findFirst({
        where: {
          trackingCode: input.trackingCode,
          productId: { in: resolvedLines.map((line) => line.productId) },
          ...(userId ? { affiliateUserId: { not: userId } } : {}),
          affiliate: { is: { affiliateProfile: { is: { status: 'APPROVED' } } } },
          product: { is: { status: 'ACTIVE', shop: { is: { status: 'APPROVED' } } } }
        },
        select: {
          id: true,
          productId: true,
          affiliate: { select: { affiliateProfile: { select: { commissionBps: true } } } }
        }
      });
      if (link) {
        for (const line of resolvedLines) {
          if (line.productId === link.productId) line.affiliateLinkId = link.id;
        }
        affiliateCommissionRates.set(link.id, link.affiliate.affiliateProfile?.commissionBps ?? 0);
      }
    }

    return {
      recipientName: input.recipientName,
      recipientPhone: input.recipientPhone,
      addressLine: input.addressLine,
      province: input.province,
      items,
      shops: shops.map((shop) => ({
        ...shop,
        discountVnd: allocations.find((allocation) => allocation.shopId === shop.shopId)?.discountVnd ?? 0
      })),
      subtotalVnd,
      shippingFeeVnd,
      discountVnd: totalDiscountVnd,
      totalVnd,
      voucher: voucher ? {
        id: voucher.id,
        code: voucher.code,
        maxUses: voucher.maxUses,
        maxUsesPerUser: voucher.maxUsesPerUser,
        budgetVnd: voucher.budgetVnd,
        budgetUsedVnd: voucher.budgetUsedVnd,
        usedCount: voucher.usedCount
      } : null,
      allocations,
      shopCommissionRates,
      affiliateCommissionRates,
      canPlaceOrder: items.every((item) => item.availableQuantity >= item.quantity),
      priceChanged: items.some((item) => item.priceChanged),
      shippingNote: 'Phí giao hàng demo: 30.000₫ cho mỗi cửa hàng, chưa tích hợp hãng vận chuyển.',
      resolvedLines
    };
  }

  private async recordCheckoutAccounting(
    transaction: Prisma.TransactionClient,
    order: { id: string; shopOrders: {
      id: string;
      shopId: string;
      subtotalVnd: number;
      shippingFeeVnd: number;
      platformFeeVnd: number;
      shopVoucherDiscountVnd: number;
      affiliateCommissionVnd: number;
      items: { id: string; affiliateLinkId: string | null; lineTotalVnd: number }[];
    }[] },
    quote: Awaited<ReturnType<CheckoutService['buildQuote']>>,
    userId: string
  ) {
    if (quote.voucher) {
      const platformFundedVnd = quote.allocations.reduce((sum, row) => sum + row.platformFundedVnd, 0);
      const shopFundedVnd = quote.allocations.reduce((sum, row) => sum + row.shopFundedVnd, 0);
      await transaction.voucherRedemption.create({
        data: {
          voucherId: quote.voucher.id,
          orderId: order.id,
          userId,
          discountVnd: quote.discountVnd,
          platformFundedVnd,
          shopFundedVnd,
          allocations: {
            create: quote.allocations.map((allocation) => ({
              shopOrderId: order.shopOrders.find((shopOrder) => shopOrder.shopId === allocation.shopId)!.id,
              discountVnd: allocation.discountVnd,
              platformFundedVnd: allocation.platformFundedVnd,
              shopFundedVnd: allocation.shopFundedVnd
            }))
          }
        }
      });
    }

    for (const shopOrder of order.shopOrders) {
      const platformFeeVnd = shopOrder.platformFeeVnd;
      const rows = [
        {
          sourceKey: `order:${order.id}:${shopOrder.id}:shop-sale`,
          partyType: LedgerPartyType.SHOP,
          partyId: shopOrder.shopId,
          entryType: 'SHOP_SALE',
          amountVnd: shopOrder.subtotalVnd
        },
        {
          sourceKey: `order:${order.id}:${shopOrder.id}:shop-fee`,
          partyType: LedgerPartyType.SHOP,
          partyId: shopOrder.shopId,
          entryType: 'SHOP_PLATFORM_FEE',
          amountVnd: -platformFeeVnd
        },
        {
          sourceKey: `order:${order.id}:${shopOrder.id}:platform-fee`,
          partyType: LedgerPartyType.PLATFORM,
          partyId: null,
          entryType: 'PLATFORM_FEE',
          amountVnd: platformFeeVnd
        },
        {
          sourceKey: `order:${order.id}:${shopOrder.id}:shipping-revenue`,
          partyType: LedgerPartyType.PLATFORM,
          partyId: null,
          entryType: 'SHIPPING_FEE_REVENUE',
          amountVnd: shopOrder.shippingFeeVnd
        }
      ];
      const shopDiscount = quote.allocations.find((allocation) => allocation.shopId === shopOrder.shopId)?.shopFundedVnd ?? 0;
      const platformDiscount = quote.allocations.find((allocation) => allocation.shopId === shopOrder.shopId)?.platformFundedVnd ?? 0;
      if (platformDiscount > 0) {
        rows.push({
          sourceKey: `order:${order.id}:${shopOrder.id}:platform-voucher`,
          partyType: LedgerPartyType.PLATFORM,
          partyId: null,
          entryType: 'PLATFORM_VOUCHER',
          amountVnd: -platformDiscount
        });
      }
      if (shopDiscount > 0) {
        rows.push({
          sourceKey: `order:${order.id}:${shopOrder.id}:shop-voucher`,
          partyType: LedgerPartyType.SHOP,
          partyId: shopOrder.shopId,
          entryType: 'SHOP_VOUCHER',
          amountVnd: -shopDiscount
        });
      }
      for (const row of rows) {
        await transaction.ledgerEntry.create({
          data: {
            ...row,
            orderId: order.id,
            shopOrderId: shopOrder.id,
            description: row.entryType.replaceAll('_', ' ')
          }
        });
      }
      for (const item of shopOrder.items) {
        if (!item.affiliateLinkId) continue;
        const rateBps = quote.affiliateCommissionRates.get(item.affiliateLinkId) ?? 0;
        const amountVnd = Math.floor(item.lineTotalVnd * rateBps / 10000);
        if (amountVnd <= 0) continue;
        const commission = await transaction.affiliateCommission.create({
          data: {
            affiliateUserId: (await transaction.affiliateLink.findUniqueOrThrow({
              where: { id: item.affiliateLinkId },
              select: { affiliateUserId: true }
            })).affiliateUserId,
            linkId: item.affiliateLinkId,
            orderItemId: item.id,
            amountVnd,
            availableAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
          }
        });
        await transaction.ledgerEntry.createMany({
          data: [
            {
              sourceKey: `affiliate:${commission.id}:platform`,
              orderId: order.id,
              shopOrderId: shopOrder.id,
              partyType: LedgerPartyType.PLATFORM,
              entryType: 'AFFILIATE_COMMISSION',
              amountVnd: -amountVnd,
              description: 'Chi phí hoa hồng tiếp thị liên kết'
            },
            {
              sourceKey: `affiliate:${commission.id}:affiliate`,
              orderId: order.id,
              shopOrderId: shopOrder.id,
              partyType: LedgerPartyType.AFFILIATE,
              partyId: commission.affiliateUserId,
              entryType: 'AFFILIATE_EARNING',
              amountVnd,
              description: 'Hoa hồng tiếp thị liên kết'
            }
          ]
        });
      }
    }
  }

  private groupLines(lines: ResolvedLine[]) {
    const groups = new Map<string, ResolvedLine[]>();
    for (const line of lines) {
      const group = groups.get(line.shopId) ?? [];
      group.push(line);
      groups.set(line.shopId, group);
    }
    return groups;
  }

  private async findByIdempotencyKey(userId: string, idempotencyKey: string) {
    return this.prisma.order.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      include: {
        shopOrders: {
          include: {
            shop: { select: { name: true } },
            items: true,
            shipment: true,
            returnRequest: true
          }
        }
      }
    });
  }

  private async transitionShopOrder(
    shopId: string,
    shopOrderId: string,
    from: ShopOrderStatus,
    to: ShopOrderStatus
  ) {
    const order = await this.prisma.shopOrder.findFirst({ where: { id: shopOrderId, shopId } });
    if (!order) throw new NotFoundException('Không tìm thấy đơn hàng của cửa hàng này.');
    if (order.status !== from) throw new ConflictException(`Chỉ đơn ở trạng thái ${from} mới được cập nhật.`);
    const updated = await this.prisma.shopOrder.updateMany({
      where: { id: shopOrderId, shopId, status: from },
      data: { status: to }
    });
    if (updated.count !== 1) throw new ConflictException('Trạng thái đơn hàng vừa thay đổi.');
    const updatedOrder = await this.prisma.shopOrder.findUniqueOrThrow({
      where: { id: shopOrderId },
      include: { shipment: true, returnRequest: true }
    });
    await this.notifications?.notifyShopOrderStatus(updatedOrder.id, to);
    return updatedOrder;
  }

  private async resolveReturnRequest(
    userId: string,
    shopId: string,
    shopOrderId: string,
    returnRequestId: string,
    status: typeof ShopReturnStatus.APPROVED | typeof ShopReturnStatus.REJECTED,
    input: ResolveReturnDto
  ) {
    await this.assertShopMembership(userId, shopId, [MembershipRole.OWNER, MembershipRole.CONSULTANT]);
    const request = await this.prisma.shopReturnRequest.findFirst({
      where: { id: returnRequestId, shopOrderId, shopOrder: { is: { shopId } } }
    });
    if (!request) throw new NotFoundException('Không tìm thấy yêu cầu hoàn hàng của cửa hàng này.');
    if (request.status !== ShopReturnStatus.REQUESTED) {
      throw new ConflictException('Yêu cầu hoàn hàng đã được xử lý.');
    }
    const updated = await this.prisma.shopReturnRequest.updateMany({
      where: { id: returnRequestId, shopOrderId, status: ShopReturnStatus.REQUESTED },
      data: { status, resolutionNote: input.resolutionNote?.trim() || null }
    });
    if (updated.count !== 1) throw new ConflictException('Trạng thái yêu cầu hoàn hàng vừa thay đổi.');
    return this.prisma.shopReturnRequest.findUniqueOrThrow({ where: { id: returnRequestId } });
  }

  private async assertShopMembership(
    userId: string,
    shopId: string,
    roles?: MembershipRole[]
  ) {
    const membership = await this.prisma.shopMembership.findUnique({
      where: { userId_shopId: { userId, shopId } }
    });
    if (!membership) {
      throw new NotFoundException('Không tìm thấy cửa hàng trong phạm vi tài khoản.');
    }
    if (roles && !roles.includes(membership.role)) {
      throw new ForbiddenException('Vai trò hiện tại không được phép thực hiện thao tác này.');
    }
  }

  private limitOrderTotalsToVisibleShops<T extends {
    userId: string;
    shopOrders: {
      subtotalVnd: number;
      shippingFeeVnd: number;
      voucherAllocations?: { discountVnd: number }[];
    }[];
  }>(order: T, userId: string): T {
    if (order.userId === userId) return order;
    const subtotalVnd = order.shopOrders.reduce((total, shopOrder) => total + shopOrder.subtotalVnd, 0);
    const shippingFeeVnd = order.shopOrders.reduce((total, shopOrder) => total + shopOrder.shippingFeeVnd, 0);
    const discountVnd = order.shopOrders.reduce(
      (total, shopOrder) => total + (shopOrder.voucherAllocations ?? []).reduce((sum, allocation) => sum + allocation.discountVnd, 0),
      0
    );
    return {
      ...order,
      subtotalVnd,
      shippingFeeVnd,
      discountVnd,
      totalVnd: subtotalVnd + shippingFeeVnd - discountVnd
    };
  }
}
