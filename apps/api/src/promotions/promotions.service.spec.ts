import { ConflictException, NotFoundException } from '@nestjs/common';
import { PromotionsService } from './promotions.service';

function createTransaction() {
  return {
    shop: { findMany: jest.fn().mockResolvedValue([{ id: 'shop-1' }]) },
    product: { findMany: jest.fn().mockResolvedValue([{ id: 'product-1' }]) },
    voucher: { findMany: jest.fn().mockResolvedValue([{ id: 'voucher-1' }]) },
    promotionEvent: { create: jest.fn().mockResolvedValue({ id: 'event-1' }) }
  };
}

describe('PromotionsService', () => {
  it('requires at least one approved shop or active product', async () => {
    const transaction = createTransaction();
    const prisma = {
      $transaction: jest.fn((callback: (tx: typeof transaction) => unknown) => callback(transaction))
    };
    const service = new PromotionsService(prisma as never);

    await expect(service.create({
      name: 'Sale 12.12',
      startsAt: '2026-12-12T00:00:00.000Z',
      endsAt: '2026-12-13T00:00:00.000Z',
      voucherIds: ['voucher-1']
    })).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects inactive or unapproved products before creating an event', async () => {
    const transaction = createTransaction();
    transaction.product.findMany.mockResolvedValue([]);
    const prisma = {
      $transaction: jest.fn((callback: (tx: typeof transaction) => unknown) => callback(transaction))
    };
    const service = new PromotionsService(prisma as never);

    await expect(service.create({
      name: 'Sale 12.12',
      startsAt: '2026-12-12T00:00:00.000Z',
      endsAt: '2026-12-13T00:00:00.000Z',
      productIds: ['product-1'],
      voucherIds: ['voucher-1']
    })).rejects.toBeInstanceOf(NotFoundException);
    expect(transaction.product.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        status: 'ACTIVE',
        shop: { status: 'APPROVED' }
      })
    }));
    expect(transaction.promotionEvent.create).not.toHaveBeenCalled();
  });

  it('creates event links only after validating participating entities', async () => {
    const transaction = createTransaction();
    const prisma = {
      $transaction: jest.fn((callback: (tx: typeof transaction) => unknown) => callback(transaction))
    };
    const service = new PromotionsService(prisma as never);

    await service.create({
      name: ' Sale 12.12 ',
      description: '  Big sale  ',
      startsAt: '2026-12-12T00:00:00.000Z',
      endsAt: '2026-12-13T00:00:00.000Z',
      shopIds: ['shop-1'],
      productIds: ['product-1'],
      voucherIds: ['voucher-1']
    });

    expect(transaction.promotionEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        name: 'Sale 12.12',
        description: 'Big sale',
        shops: { create: [{ shop: { connect: { id: 'shop-1' } } }] },
        products: { create: [{ product: { connect: { id: 'product-1' } } }] },
        vouchers: { create: [{ voucher: { connect: { id: 'voucher-1' } } }] }
      })
    }));
  });

  it('rejects events whose end time is not after their start time', async () => {
    const prisma = { $transaction: jest.fn() };
    const service = new PromotionsService(prisma as never);

    await expect(service.create({
      name: 'Sale',
      startsAt: '2026-12-13T00:00:00.000Z',
      endsAt: '2026-12-12T00:00:00.000Z',
      shopIds: ['shop-1'],
      voucherIds: ['voucher-1']
    })).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('requires at least one voucher', async () => {
    const prisma = { $transaction: jest.fn() };
    const service = new PromotionsService(prisma as never);

    await expect(service.create({
      name: 'Sale',
      startsAt: '2026-12-12T00:00:00.000Z',
      endsAt: '2026-12-13T00:00:00.000Z',
      shopIds: ['shop-1'],
      voucherIds: []
    })).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('requires an existing voucher to overlap the event period', async () => {
    const transaction = createTransaction();
    transaction.voucher.findMany.mockResolvedValue([]);
    const prisma = {
      $transaction: jest.fn((callback: (tx: typeof transaction) => unknown) => callback(transaction))
    };
    const service = new PromotionsService(prisma as never);

    await expect(service.create({
      name: 'Sale 12.12',
      startsAt: '2026-12-12T00:00:00.000Z',
      endsAt: '2026-12-13T00:00:00.000Z',
      shopIds: ['shop-1'],
      voucherIds: ['voucher-1']
    })).rejects.toBeInstanceOf(NotFoundException);
    expect(transaction.voucher.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        isActive: true,
        startsAt: { lte: new Date('2026-12-13T00:00:00.000Z') },
        endsAt: { gt: new Date('2026-12-12T00:00:00.000Z') }
      })
    }));
    expect(transaction.promotionEvent.create).not.toHaveBeenCalled();
  });
});
