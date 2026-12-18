import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaClient, ProductStatus, ShopOrderStatus } from '@prisma/client';

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaClient) {}

  async list(search?: string, categoryId?: string) {
    const term = search?.trim();
    const products = await this.prisma.product.findMany({
      where: {
        status: ProductStatus.ACTIVE,
        shop: { status: 'APPROVED' },
        ...(categoryId ? { categoryId } : {}),
        ...(term
          ? {
              OR: [
                { name: { contains: term } },
                { brand: { contains: term } },
                { variants: { some: { sku: { contains: term } } } }
              ]
            }
          : {})
      },
      include: {
        shop: { select: { id: true, name: true, slug: true } },
        media: { orderBy: { position: 'asc' } },
        variants: { select: { id: true, sku: true, name: true, attributes: true, priceVnd: true, stockQuantity: true } }
      },
      orderBy: { createdAt: 'desc' },
      take: 50
    });
    return products.map((product) => this.presentProduct(product));
  }

  async detail(productId: string) {
    const product = await this.prisma.product.findFirst({
      where: {
        id: productId,
        status: ProductStatus.ACTIVE,
        shop: { status: 'APPROVED' }
      },
      include: {
        category: { select: { id: true, name: true } },
        shop: { select: { id: true, name: true, slug: true } },
        media: { orderBy: { position: 'asc' } },
        variants: {
          select: {
            id: true,
            sku: true,
            name: true,
            attributes: true,
            priceVnd: true,
            stockQuantity: true
          }
        }
      }
    });
    if (!product) throw new NotFoundException('Sản phẩm không tồn tại hoặc không còn được bán.');

    const sales = await this.prisma.orderItem.groupBy({
      by: ['productId'],
      where: { shopOrder: { is: { status: { not: ShopOrderStatus.CANCELLED } } } },
      _sum: { quantity: true },
      orderBy: { _sum: { quantity: 'desc' } },
      take: 30
    });
    const soldCountByProduct = new Map(
      sales.map((item) => [item.productId, item._sum.quantity ?? 0])
    );
    const popularIds = sales.map((item) => item.productId);
    const candidates = await this.prisma.product.findMany({
      where: {
        id: { not: product.id },
        status: ProductStatus.ACTIVE,
        shop: { status: 'APPROVED' },
        OR: [
          ...(product.categoryId ? [{ categoryId: product.categoryId }] : []),
          ...(popularIds.length ? [{ id: { in: popularIds } }] : [])
        ]
      },
      include: {
        shop: { select: { id: true, name: true, slug: true } },
        variants: {
          select: {
            id: true,
            sku: true,
            name: true,
            attributes: true,
            priceVnd: true,
            stockQuantity: true
          }
        }
      },
      take: 30
    });
    const recommendations = candidates
      .map((candidate) => ({
        ...this.presentProduct(candidate),
        soldCount: soldCountByProduct.get(candidate.id) ?? 0,
        recommendationReason: product.categoryId && candidate.categoryId === product.categoryId
          ? 'Cùng danh mục'
          : 'Bán chạy'
      }))
      .sort((left, right) => {
        const leftRelated = left.recommendationReason === 'Cùng danh mục' ? 1 : 0;
        const rightRelated = right.recommendationReason === 'Cùng danh mục' ? 1 : 0;
        return rightRelated - leftRelated || right.soldCount - left.soldCount;
      })
      .slice(0, 8);

    return {
      ...this.presentProduct(product),
      category: product.category,
      recommendations
    };
  }

  async categories() {
    return this.prisma.category.findMany({
      select: { id: true, name: true },
      orderBy: { name: 'asc' }
    });
  }

  private presentProduct<
    T extends {
      id: string;
      name: string;
      slug: string;
      description: string;
      brand: string | null;
      categoryId?: string | null;
      shop: { id: string; name: string; slug: string };
      media?: { id: string; url: string; type: string; position: number }[];
      variants: {
        id: string;
        sku: string;
        name: string;
        attributes: unknown;
        priceVnd: number;
        stockQuantity: number;
      }[];
    }
  >(product: T) {
    return {
      id: product.id,
      name: product.name,
      slug: product.slug,
      description: product.description,
      brand: product.brand,
      categoryId: product.categoryId,
      shop: product.shop,
      media: product.media ?? [],
      variants: product.variants.map((variant) => ({
        ...variant,
        inStock: variant.stockQuantity > 0
      }))
    };
  }
}
