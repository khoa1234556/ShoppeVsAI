import { MembershipRole, PrismaClient, ProductStatus, ShopStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('Demo123!', 12);
  const owner = await prisma.user.upsert({
    where: { email: 'owner@demo.local' },
    update: { passwordHash, fullName: 'Chủ cửa hàng Demo' },
    create: { email: 'owner@demo.local', passwordHash, fullName: 'Chủ cửa hàng Demo' }
  });
  const buyer = await prisma.user.upsert({
    where: { email: 'customer@demo.local' },
    update: { passwordHash, fullName: 'Khách hàng Demo' },
    create: { email: 'customer@demo.local', passwordHash, fullName: 'Khách hàng Demo' }
  });
  const secondBuyer = await prisma.user.upsert({
    where: { email: 'customer2@demo.local' },
    update: { passwordHash, fullName: 'Khách hàng Demo 2' },
    create: { email: 'customer2@demo.local', passwordHash, fullName: 'Khách hàng Demo 2' }
  });
  const admin = await prisma.user.upsert({
    where: { email: 'admin@demo.local' },
    update: { passwordHash, fullName: 'Quản trị sàn Demo', isPlatformAdmin: true },
    create: { email: 'admin@demo.local', passwordHash, fullName: 'Quản trị sàn Demo', isPlatformAdmin: true }
  });
  const affiliate = await prisma.user.upsert({
    where: { email: 'kol@demo.local' },
    update: { passwordHash, fullName: 'KOL Demo' },
    create: { email: 'kol@demo.local', passwordHash, fullName: 'KOL Demo' }
  });
  await prisma.user.upsert({
    where: { email: 'courier@demo.local' },
    update: { passwordHash, fullName: 'Nhân viên giao hàng Demo', isCourier: true },
    create: { email: 'courier@demo.local', passwordHash, fullName: 'Nhân viên giao hàng Demo', isCourier: true }
  });

  const category = await prisma.category.upsert({
    where: { slug: 'do-gia-dung' },
    update: { name: 'Đồ gia dụng' },
    create: { slug: 'do-gia-dung', name: 'Đồ gia dụng' }
  });
  const shop = await prisma.shop.upsert({
    where: { slug: 'nha-xinh-demo' },
    update: { name: 'Nhà Xinh Demo', status: ShopStatus.APPROVED },
    create: { slug: 'nha-xinh-demo', name: 'Nhà Xinh Demo', status: ShopStatus.APPROVED }
  });
  await prisma.shopMembership.upsert({
    where: { userId_shopId: { userId: owner.id, shopId: shop.id } },
    update: { role: MembershipRole.OWNER },
    create: { userId: owner.id, shopId: shop.id, role: MembershipRole.OWNER }
  });
  const secondShop = await prisma.shop.upsert({
    where: { slug: 'gom-nha-minh-demo' },
    update: { name: 'Gốm Nhà Mình Demo', status: ShopStatus.APPROVED },
    create: { slug: 'gom-nha-minh-demo', name: 'Gốm Nhà Mình Demo', status: ShopStatus.APPROVED }
  });
  await prisma.shopMembership.upsert({
    where: { userId_shopId: { userId: owner.id, shopId: secondShop.id } },
    update: { role: MembershipRole.OWNER },
    create: { userId: owner.id, shopId: secondShop.id, role: MembershipRole.OWNER }
  });

  const products = [
    {
      shopId: shop.id,
      slug: 'binh-pha-ca-phe',
      name: 'Bình pha cà phê thủy tinh',
      description: 'Bình pha cà phê thủy tinh chịu nhiệt, phù hợp pha pour-over tại nhà.',
      sku: 'COFFEE-GLASS-01',
      priceVnd: 249000,
      stockQuantity: 18,
      attributes: { material: 'Thủy tinh', capacity: '600ml' }
    },
    {
      shopId: shop.id,
      slug: 'ao-khoac-gio',
      name: 'Áo khoác gió unisex',
      description: 'Áo khoác gió nhẹ, nhiều kích cỡ; sản phẩm mẫu để thử danh mục.',
      sku: 'JACKET-WIND-M',
      priceVnd: 389000,
      stockQuantity: 12,
      attributes: { size: 'M', color: 'Xanh navy' }
    },
    {
      shopId: secondShop.id,
      slug: 'ly-gom-thu-cong',
      name: 'Ly gốm thủ công men ngà',
      description: 'Ly gốm thủ công men ngà, dung tích 350ml, phù hợp dùng cùng cà phê tại nhà.',
      sku: 'CERAMIC-CUP-01',
      priceVnd: 159000,
      stockQuantity: 24,
      attributes: { material: 'Gốm', capacity: '350ml' }
    }
  ];
  for (const item of products) {
    const product = await prisma.product.upsert({
      where: { shopId_slug: { shopId: item.shopId, slug: item.slug } },
      update: {
        name: item.name, description: item.description, status: ProductStatus.ACTIVE,
        categoryId: category.id
      },
      create: {
        shopId: item.shopId, categoryId: category.id, slug: item.slug, name: item.name,
        description: item.description, status: ProductStatus.ACTIVE
      }
    });
    await prisma.productVariant.upsert({
      where: { sku: item.sku },
      update: {
        name: 'Mặc định', priceVnd: item.priceVnd, stockQuantity: item.stockQuantity,
        attributes: item.attributes
      },
      create: {
        productId: product.id, sku: item.sku, name: 'Mặc định',
        priceVnd: item.priceVnd, stockQuantity: item.stockQuantity, attributes: item.attributes
      }
    });
  }

  await prisma.affiliateProfile.upsert({
    where: { userId: affiliate.id },
    update: { status: 'APPROVED' },
    create: { userId: affiliate.id, status: 'APPROVED' }
  });
  const affiliateProduct = await prisma.product.findUniqueOrThrow({
    where: { shopId_slug: { shopId: shop.id, slug: 'binh-pha-ca-phe' } }
  });
  await prisma.affiliateLink.upsert({
    where: { trackingCode: 'demo-kol-link' },
    update: { affiliateUserId: affiliate.id, productId: affiliateProduct.id },
    create: {
      trackingCode: 'demo-kol-link',
      affiliateUserId: affiliate.id,
      productId: affiliateProduct.id
    }
  });
  const now = new Date();
  const startsAt = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const endsAt = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
  await prisma.voucher.upsert({
    where: { code: 'GIAMSAN10' },
    update: { name: 'Voucher sàn Demo', isActive: true, startsAt, endsAt },
    create: {
      code: 'GIAMSAN10',
      name: 'Voucher sàn Demo',
      fundingSource: 'PLATFORM',
      discountType: 'PERCENTAGE',
      discountValue: 1000,
      maxDiscountVnd: 50000,
      minimumProductPriceVnd: 100000,
      minimumSubtotalVnd: 200000,
      maxUses: 1000,
      maxUsesPerUser: 3,
      budgetVnd: 50000000,
      startsAt,
      endsAt
    }
  });
  await prisma.voucher.upsert({
    where: { code: 'NHAXINH20' },
    update: { name: 'Voucher Nhà Xinh Demo', isActive: true, startsAt, endsAt },
    create: {
      code: 'NHAXINH20',
      name: 'Voucher Nhà Xinh Demo',
      fundingSource: 'SHOP',
      shopId: shop.id,
      discountType: 'FIXED',
      discountValue: 20000,
      minimumProductPriceVnd: 100000,
      maxUses: 100,
      maxUsesPerUser: 2,
      budgetVnd: 2000000,
      startsAt,
      endsAt
    }
  });
  await prisma.voucherWallet.upsert({
    where: { shopId: shop.id },
    update: {},
    create: { shopId: shop.id, remainingUses: 100, remainingBudgetVnd: 5000000 }
  });
  await prisma.voucherPackage.upsert({
    where: { id: 'voucher-package-demo' },
    update: { name: 'Gói cửa hàng Demo', isActive: true },
    create: {
      id: 'voucher-package-demo',
      name: 'Gói cửa hàng Demo',
      purchasePriceVnd: 1000000,
      discountBudgetVnd: 1500000,
      voucherUses: 50
    }
  });

  await prisma.user.update({ where: { id: buyer.id }, data: { fullName: 'Khách hàng Demo' } });
  await prisma.user.update({ where: { id: secondBuyer.id }, data: { fullName: 'Khách hàng Demo 2' } });
  await prisma.user.update({ where: { id: admin.id }, data: { isPlatformAdmin: true } });
  console.log('Seed hoàn tất. Mật khẩu chung: Demo123! · owner@demo.local · customer@demo.local · customer2@demo.local · kol@demo.local · admin@demo.local · courier@demo.local');
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
