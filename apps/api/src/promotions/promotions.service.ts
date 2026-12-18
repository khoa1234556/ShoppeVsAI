import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ProductStatus, ShopStatus, PrismaClient } from '@prisma/client';
import { CreatePromotionEventDto } from './promotions.dto';

@Injectable()
export class PromotionsService {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: CreatePromotionEventDto) {
    const shopIds = [...new Set(input.shopIds ?? [])];
    const productIds = [...new Set(input.productIds ?? [])];
    const voucherIds = [...new Set(input.voucherIds ?? [])];
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);
    if (input.name.trim().length < 2) throw new ConflictException('Tên sự kiện cần ít nhất 2 ký tự.');
    if (endsAt <= startsAt) throw new ConflictException('Ngày kết thúc phải sau ngày bắt đầu.');
    if (!shopIds.length && !productIds.length) {
      throw new ConflictException('Chọn ít nhất một cửa hàng hoặc sản phẩm cho sự kiện.');
    }
    if (!voucherIds.length) {
      throw new ConflictException('Chọn ít nhất một voucher hiện có cho sự kiện.');
    }

    return this.prisma.$transaction(async (transaction) => {
      const [shops, products, vouchers] = await Promise.all([
        shopIds.length
          ? transaction.shop.findMany({
              where: { id: { in: shopIds }, status: ShopStatus.APPROVED },
              select: { id: true }
            })
          : [],
        productIds.length
          ? transaction.product.findMany({
              where: {
                id: { in: productIds },
                status: ProductStatus.ACTIVE,
                shop: { status: ShopStatus.APPROVED }
              },
              select: { id: true }
            })
          : [],
        voucherIds.length
          ? transaction.voucher.findMany({
              where: {
                id: { in: voucherIds },
                isActive: true,
                startsAt: { lte: endsAt },
                endsAt: { gt: startsAt }
              },
              select: { id: true }
            })
          : []
      ]);

      if (shops.length !== shopIds.length) {
        throw new NotFoundException('Một hoặc nhiều cửa hàng không tồn tại hoặc chưa được duyệt.');
      }
      if (products.length !== productIds.length) {
        throw new NotFoundException('Một hoặc nhiều sản phẩm không còn hoạt động hoặc cửa hàng chưa được duyệt.');
      }
      if (vouchers.length !== voucherIds.length) {
        throw new NotFoundException('Một hoặc nhiều voucher không tồn tại, đã bị tắt hoặc không nằm trong thời gian sự kiện.');
      }

      return transaction.promotionEvent.create({
        data: {
          name: input.name.trim(),
          description: input.description?.trim() || null,
          startsAt,
          endsAt,
          shops: { create: shopIds.map((shopId) => ({ shop: { connect: { id: shopId } } })) },
          products: { create: productIds.map((productId) => ({ product: { connect: { id: productId } } })) },
          vouchers: { create: voucherIds.map((voucherId) => ({ voucher: { connect: { id: voucherId } } })) }
        },
        include: {
          shops: { include: { shop: { select: { id: true, name: true, slug: true } } } },
          products: { include: { product: { select: { id: true, name: true } } } },
          vouchers: { include: { voucher: { select: { id: true, code: true, name: true } } } }
        }
      });
    });
  }

  async listPublic() {
    const now = new Date();
    const events = await this.prisma.promotionEvent.findMany({
      where: { isActive: true, startsAt: { lte: now }, endsAt: { gt: now } },
      orderBy: { startsAt: 'asc' },
      include: {
        shops: {
          where: { shop: { status: ShopStatus.APPROVED } },
          include: { shop: { select: { id: true, name: true, slug: true } } }
        },
        vouchers: {
          where: {
            voucher: {
              isActive: true,
              startsAt: { lte: now },
              endsAt: { gt: now }
            }
          },
          include: {
            voucher: {
              select: {
                id: true,
                code: true,
                name: true,
                discountType: true,
                discountValue: true,
                maxDiscountVnd: true,
                minimumSubtotalVnd: true
              }
            }
          }
        }
      }
    });

    return Promise.all(events.map(async (event) => {
      const shopIds = event.shops.map(({ shop }) => shop.id);
      const products = await this.prisma.product.findMany({
        where: {
          status: ProductStatus.ACTIVE,
          shop: { status: ShopStatus.APPROVED },
          OR: [
            { shopId: { in: shopIds } },
            { promotionEvents: { some: { eventId: event.id } } }
          ]
        },
        include: {
          shop: { select: { id: true, name: true, slug: true } },
          media: { orderBy: { position: 'asc' } },
          variants: {
            select: { id: true, sku: true, name: true, attributes: true, priceVnd: true, stockQuantity: true }
          }
        },
        orderBy: { name: 'asc' }
      });
      return {
        id: event.id,
        name: event.name,
        description: event.description,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        shops: event.shops.map(({ shop }) => shop),
        products: products.map((product) => ({
          ...product,
          variants: product.variants.map((variant) => ({ ...variant, inStock: variant.stockQuantity > 0 }))
        })),
        vouchers: event.vouchers.map(({ voucher }) => voucher)
      };
    }));
  }

  listAdmin() {
    return this.prisma.promotionEvent.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { shops: true, products: true, vouchers: true } }
      }
    });
  }

  async options() {
    const now = new Date();
    const [shops, products, vouchers] = await Promise.all([
      this.prisma.shop.findMany({
        where: { status: ShopStatus.APPROVED },
        select: { id: true, name: true, slug: true },
        orderBy: { name: 'asc' }
      }),
      this.prisma.product.findMany({
        where: { status: ProductStatus.ACTIVE, shop: { status: ShopStatus.APPROVED } },
        select: { id: true, name: true, shop: { select: { id: true, name: true } } },
        orderBy: { name: 'asc' }
      }),
      this.prisma.voucher.findMany({
        where: { isActive: true, endsAt: { gt: now } },
        select: { id: true, code: true, name: true, fundingSource: true, shopId: true },
        orderBy: { createdAt: 'desc' }
      })
    ]);
    return { shops, products, vouchers };
  }
}
