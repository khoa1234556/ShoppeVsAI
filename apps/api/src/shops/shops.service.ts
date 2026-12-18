import {
  ConflictException,
  ForbiddenException,
  Injectable,
  BadRequestException,
  NotFoundException
} from '@nestjs/common';
import { MembershipRole, Prisma, PrismaClient, ProductMediaType, ProductStatus, ShopStatus } from '@prisma/client';
import { AddShopStaffDto, CreateProductDto, UpdateStockDto } from './shops.dto';

@Injectable()
export class ShopsService {
  constructor(private readonly prisma: PrismaClient) {}

  async listStaff(userId: string, shopId: string) {
    await this.assertOwner(userId, shopId);
    return this.prisma.shopMembership.findMany({
      where: { shopId },
      include: { user: { select: { id: true, email: true, fullName: true, isActive: true } } },
      orderBy: { createdAt: 'asc' }
    });
  }

  async addStaff(userId: string, shopId: string, input: AddShopStaffDto) {
    await this.assertOwner(userId, shopId);
    const user = await this.prisma.user.findUnique({
      where: { email: input.email.toLowerCase() },
      select: { id: true, isActive: true }
    });
    if (!user || !user.isActive) throw new NotFoundException('Không tìm thấy tài khoản đang hoạt động với email này.');

    try {
      return await this.prisma.shopMembership.create({
        data: { userId: user.id, shopId, role: input.role },
        include: { user: { select: { id: true, email: true, fullName: true, isActive: true } } }
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Tài khoản này đã có quyền truy cập cửa hàng.');
      }
      throw error;
    }
  }

  async removeStaff(userId: string, shopId: string, membershipId: string) {
    await this.assertOwner(userId, shopId);
    const membership = await this.prisma.shopMembership.findFirst({
      where: { id: membershipId, shopId }
    });
    if (!membership) throw new NotFoundException('Không tìm thấy nhân viên trong cửa hàng này.');
    if (membership.role === MembershipRole.OWNER) {
      throw new ConflictException('Không thể xóa chủ sở hữu cửa hàng.');
    }
    await this.prisma.shopMembership.delete({ where: { id: membership.id } });
    return { success: true };
  }

  async listProducts(userId: string, shopId: string) {
    await this.assertOwner(userId, shopId);
    return this.prisma.product.findMany({
      where: { shopId },
      include: {
        variants: {
          select: { id: true, sku: true, name: true, priceVnd: true, stockQuantity: true }
        },
        media: { orderBy: { position: 'asc' } }
      },
      orderBy: { createdAt: 'desc' }
    });
  }

  async updateStock(userId: string, shopId: string, variantId: string, input: UpdateStockDto) {
    await this.assertOwner(userId, shopId);
    const updated = await this.prisma.productVariant.updateMany({
      where: { id: variantId, product: { is: { shopId } } },
      data: { stockQuantity: input.stockQuantity }
    });
    if (updated.count !== 1) throw new NotFoundException('Không tìm thấy biến thể trong cửa hàng này.');
    return this.prisma.productVariant.findUniqueOrThrow({
      where: { id: variantId },
      select: {
        id: true,
        sku: true,
        name: true,
        priceVnd: true,
        stockQuantity: true,
        product: { select: { id: true, name: true } }
      }
    });
  }

  async createProduct(userId: string, shopId: string, input: CreateProductDto) {
    const membership = await this.prisma.shopMembership.findUnique({
      where: { userId_shopId: { userId, shopId } }
    });
    if (!membership) throw new NotFoundException('Không tìm thấy cửa hàng trong phạm vi tài khoản.');
    if (membership.role !== MembershipRole.OWNER) {
      throw new ForbiddenException('Chỉ chủ cửa hàng được tạo sản phẩm trong giai đoạn này.');
    }

    const shop = await this.prisma.shop.findUnique({ where: { id: shopId } });
    if (!shop) throw new NotFoundException('Không tìm thấy cửa hàng.');
    if (shop.status !== ShopStatus.APPROVED) {
      throw new ConflictException('Cửa hàng cần được duyệt trước khi đăng bán sản phẩm.');
    }
    if (input.categoryId) {
      const category = await this.prisma.category.findUnique({ where: { id: input.categoryId } });
      if (!category) throw new NotFoundException('Không tìm thấy danh mục.');
    }

    const slug = this.slugify(`${input.name}-${input.sku}`).slice(0, 191);
    try {
      return await this.prisma.product.create({
        data: {
          shopId,
          categoryId: input.categoryId ?? null,
          name: input.name.trim(),
          slug,
          description: input.description.trim(),
          brand: input.brand?.trim(),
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
              type: this.mediaType(url),
              position
            }))
          }
        },
        include: {
          shop: { select: { id: true, name: true, slug: true } },
          variants: true,
          media: { orderBy: { position: 'asc' } }
        }
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('SKU hoặc đường dẫn sản phẩm đã tồn tại.');
      }
      throw error;
    }
  }

  async updateProduct(userId: string, shopId: string, productId: string, input: CreateProductDto) {
    await this.assertOwner(userId, shopId);
    if (input.categoryId) {
      const category = await this.prisma.category.findUnique({ where: { id: input.categoryId } });
      if (!category) throw new NotFoundException('Không tìm thấy danh mục.');
    }

    const product = await this.prisma.product.findFirst({
      where: { id: productId, shopId },
      include: { variants: { orderBy: { createdAt: 'asc' }, take: 1 } }
    });
    if (!product || !product.variants[0]) {
      throw new NotFoundException('Không tìm thấy sản phẩm trong cửa hàng này.');
    }
    const slug = this.slugify(`${input.name}-${input.sku}`).slice(0, 191);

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
            status: ProductStatus.ACTIVE,
            variants: {
              update: {
                where: { id: product.variants[0].id },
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
                type: this.mediaType(url),
                position
              }))
            }
          }
        });
        return transaction.product.findUniqueOrThrow({
          where: { id: productId },
          include: {
            shop: { select: { id: true, name: true, slug: true } },
            variants: true,
            media: { orderBy: { position: 'asc' } }
          }
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('SKU hoặc đường dẫn sản phẩm đã tồn tại.');
      }
      throw error;
    }
  }

  async removeProduct(userId: string, shopId: string, productId: string) {
    await this.assertOwner(userId, shopId);
    const product = await this.prisma.product.findFirst({
      where: { id: productId, shopId },
      select: { id: true }
    });
    if (!product) throw new NotFoundException('Không tìm thấy sản phẩm trong cửa hàng này.');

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

  async addProductMedia(userId: string, shopId: string, files: { filename: string; mimetype: string }[] | undefined) {
    await this.assertOwner(userId, shopId);
    if (!files?.length) throw new BadRequestException('Chọn ít nhất một ảnh hoặc video.');
    return files.map((file) => ({
      url: `/uploads/${file.filename}`,
      type: file.mimetype.startsWith('video/') ? ProductMediaType.VIDEO : ProductMediaType.IMAGE
    }));
  }

  private mediaType(url: string) {
    return /\.(mp4|webm)$/i.test(url) ? ProductMediaType.VIDEO : ProductMediaType.IMAGE;
  }

  private slugify(value: string) {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }

  private async assertOwner(userId: string, shopId: string) {
    const membership = await this.prisma.shopMembership.findUnique({
      where: { userId_shopId: { userId, shopId } }
    });
    if (!membership) throw new NotFoundException('Không tìm thấy cửa hàng trong phạm vi tài khoản.');
    if (membership.role !== MembershipRole.OWNER) {
      throw new ForbiddenException('Chỉ chủ cửa hàng được quản lý tồn kho trong giai đoạn này.');
    }
  }
}
