import { ConflictException, NotFoundException } from '@nestjs/common';
import { CheckoutService } from './checkout.service';
import { CheckoutQuoteDto } from './checkout.dto';

const products = [
  {
    id: 'variant-1',
    productId: 'product-1',
    name: 'Mặc định',
    sku: 'SKU-1',
    priceVnd: 249000,
    stockQuantity: 5,
    product: {
      id: 'product-1',
      name: 'Bình pha cà phê',
      status: 'ACTIVE',
      shop: { id: 'shop-1', name: 'Nhà Xinh', status: 'APPROVED' }
    }
  },
  {
    id: 'variant-2',
    productId: 'product-2',
    name: 'Mặc định',
    sku: 'SKU-2',
    priceVnd: 159000,
    stockQuantity: 0,
    product: {
      id: 'product-2',
      name: 'Ly gốm',
      status: 'ACTIVE',
      shop: { id: 'shop-2', name: 'Gốm Nhà Mình', status: 'APPROVED' }
    }
  }
];

const input: CheckoutQuoteDto = {
  recipientName: 'Khách Demo',
  recipientPhone: '0901234567',
  addressLine: '123 Đường Demo, Phường 1',
  province: 'Hồ Chí Minh',
  lines: [
    { variantId: 'variant-1', quantity: 1, expectedUnitPriceVnd: 249000 },
    { variantId: 'variant-2', quantity: 1, expectedUnitPriceVnd: 159000 }
  ]
};

describe('CheckoutService', () => {
  it('quotes per-shop shipping and flags unavailable stock for a multi-shop cart', async () => {
    const prisma = {
      productVariant: { findMany: jest.fn().mockResolvedValue(products) }
    };
    const service = new CheckoutService(prisma as never);

    const quote = await service.quote('buyer-1', input);

    expect(quote.shops).toHaveLength(2);
    expect(quote.subtotalVnd).toBe(408000);
    expect(quote.shippingFeeVnd).toBe(60000);
    expect(quote.totalVnd).toBe(468000);
    expect(quote.canPlaceOrder).toBe(false);
  });

  it('applies voucher discounts to eligible lines and allocates every đồng across shops', async () => {
    const prisma = {
      productVariant: { findMany: jest.fn().mockResolvedValue(products) },
      voucher: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'voucher-1',
          code: 'GIAM10',
          fundingSource: 'PLATFORM',
          shopId: null,
          discountType: 'PERCENTAGE',
          discountValue: 1000,
          maxDiscountVnd: 50000,
          minimumProductPriceVnd: 100000,
          minimumSubtotalVnd: 300000,
          maxUses: 10,
          maxUsesPerUser: 2,
          usedCount: 0,
          budgetVnd: 100000,
          budgetUsedVnd: 0
        })
      },
      voucherRedemption: { count: jest.fn().mockResolvedValue(0) }
    };
    const service = new CheckoutService(prisma as never);

    const quote = await service.quote('buyer-1', { ...input, voucherCode: 'GIAM10' });

    expect(quote.discountVnd).toBe(40800);
    expect(quote.totalVnd).toBe(427200);
    expect(quote.shops.reduce((sum, shop) => sum + shop.discountVnd, 0)).toBe(quote.discountVnd);
  });

  it('rejects a changed price before attempting to decrement stock', async () => {
    const transaction = {
      order: { findUnique: jest.fn().mockResolvedValue(null) },
      productVariant: {
        findMany: jest.fn().mockResolvedValue([products[0]]),
        updateMany: jest.fn()
      }
    };
    const prisma = {
      order: { findUnique: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn((run: (tx: typeof transaction) => Promise<unknown>) => run(transaction))
    };
    const service = new CheckoutService(prisma as never);

    await expect(service.createOrder('buyer-1', 'idempotency-key-1', {
      ...input,
      lines: [{ variantId: 'variant-1', quantity: 1, expectedUnitPriceVnd: 200000 }]
    })).rejects.toBeInstanceOf(ConflictException);
    expect(transaction.productVariant.updateMany).not.toHaveBeenCalled();
  });

  it('returns an existing idempotent order without starting a transaction', async () => {
    const existing = { id: 'order-1' };
    const prisma = {
      order: { findUnique: jest.fn().mockResolvedValue(existing) },
      $transaction: jest.fn()
    };
    const service = new CheckoutService(prisma as never);

    await expect(service.createOrder('buyer-1', 'idempotency-key-1', input)).resolves.toBe(existing);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('only returns an order when it belongs to the requesting user', async () => {
    const prisma = { order: { findFirst: jest.fn().mockResolvedValue(null) } };
    const service = new CheckoutService(prisma as never);

    await expect(service.getOrder('different-user', 'order-1')).rejects.toBeInstanceOf(NotFoundException);
    const query = prisma.order.findFirst.mock.calls[0][0];
    expect(query.where).toMatchObject({
      id: 'order-1',
      OR: [
        { userId: 'different-user' },
        {
          shopOrders: {
            some: {
              OR: [
                { shop: { is: { memberships: { some: { userId: 'different-user' } } } } },
                { shipment: { is: { courierUserId: 'different-user' } } }
              ]
            }
          }
        }
      ]
    });
    expect(query.include.shopOrders.where.OR).toEqual([
      { order: { is: { userId: 'different-user' } } },
      { shop: { is: { memberships: { some: { userId: 'different-user' } } } } },
      { shipment: { is: { courierUserId: 'different-user' } } }
    ]);
  });

  it('lists only orders owned by the user or assigned to their shop or courier account', async () => {
    const prisma = { order: { findMany: jest.fn().mockResolvedValue([]) } };
    const service = new CheckoutService(prisma as never);

    await service.getMyOrders('user-1');

    expect(prisma.order.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        OR: [
          { userId: 'user-1' },
          {
            shopOrders: {
              some: {
                OR: [
                  { shop: { is: { memberships: { some: { userId: 'user-1' } } } } },
                  { shipment: { is: { courierUserId: 'user-1' } } }
                ]
              }
            }
          }
        ]
      }
    }));
  });

  it('returns an order to its assigned courier with only the assigned shop order', async () => {
    const assignedOrder = {
      id: 'order-1',
      userId: 'buyer-1',
      subtotalVnd: 970000,
      shippingFeeVnd: 30000,
      totalVnd: 1000000,
      shopOrders: [{ id: 'shop-order-1', subtotalVnd: 70000, shippingFeeVnd: 30000 }]
    };
    const prisma = { order: { findFirst: jest.fn().mockResolvedValue(assignedOrder) } };
    const service = new CheckoutService(prisma as never);

    await expect(service.getOrder('courier-1', 'order-1')).resolves.toMatchObject({
      id: 'order-1',
      subtotalVnd: 70000,
      shippingFeeVnd: 30000,
      totalVnd: 100000
    });
    const query = prisma.order.findFirst.mock.calls[0][0];
    expect(query.where.OR[1].shopOrders.some.OR[1]).toEqual({
      shipment: { is: { courierUserId: 'courier-1' } }
    });
    expect(query.include.shopOrders.where.OR[2]).toEqual({
      shipment: { is: { courierUserId: 'courier-1' } }
    });
  });

  it('only accepts return requests after the shop order is delivered', async () => {
    const prisma = {
      shopOrder: {
        findFirst: jest.fn().mockResolvedValue({ status: 'SHIPPED', returnRequest: null })
      },
      shopReturnRequest: { create: jest.fn() }
    };
    const service = new CheckoutService(prisma as never);

    await expect(service.createReturnRequest('buyer-1', 'order-1', 'shop-order-1', {
      reason: 'Sản phẩm bị lỗi'
    })).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.shopReturnRequest.create).not.toHaveBeenCalled();
  });

  it('restocks items only when an approved return is completed', async () => {
    const transaction = {
      shopReturnRequest: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'return-1',
          shopOrderId: 'shop-order-1',
          status: 'APPROVED',
          shopOrder: {
            orderId: 'order-1',
            items: [
              { variantId: 'variant-1', quantity: 2 },
              { variantId: 'variant-2', quantity: 1 }
            ]
          }
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'return-1', status: 'COMPLETED' })
      },
      productVariant: { update: jest.fn().mockResolvedValue({}) },
      affiliateCommission: { findUnique: jest.fn().mockResolvedValue(null) },
      ledgerEntry: {
        findMany: jest.fn().mockResolvedValue([{
          id: 'entry-1',
          orderId: 'order-1',
          shopOrderId: 'shop-order-1',
          partyType: 'SHOP',
          partyId: 'shop-1',
          entryType: 'SHOP_SALE',
          amountVnd: 100000,
          description: 'Sale'
        }]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        createMany: jest.fn().mockResolvedValue({ count: 1 })
      }
    };
    const prisma = {
      shopMembership: { findUnique: jest.fn().mockResolvedValue({ role: 'OWNER' }) },
      $transaction: jest.fn((run: (tx: typeof transaction) => Promise<unknown>) => run(transaction))
    };
    const service = new CheckoutService(prisma as never);

    await expect(service.completeReturnRequest('owner-1', 'shop-1', 'shop-order-1', 'return-1'))
      .resolves.toMatchObject({ status: 'COMPLETED' });
    expect(transaction.productVariant.update).toHaveBeenNthCalledWith(1, {
      where: { id: 'variant-1' },
      data: { stockQuantity: { increment: 2 } }
    });
    expect(transaction.productVariant.update).toHaveBeenNthCalledWith(2, {
      where: { id: 'variant-2' },
      data: { stockQuantity: { increment: 1 } }
    });
    expect(transaction.ledgerEntry.createMany).toHaveBeenCalledWith({
      data: [{
        sourceKey: 'return:return-1:ledger:entry-1',
        orderId: 'order-1',
        shopOrderId: 'shop-order-1',
        partyType: 'SHOP',
        partyId: 'shop-1',
        entryType: 'SHOP_SALE_REVERSAL',
        amountVnd: -100000,
        status: 'POSTED',
        description: 'Hoàn nhập: Sale'
      }]
    });
  });
});
