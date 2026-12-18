import { ForbiddenException } from '@nestjs/common';
import { ShopsService } from './shops.service';

describe('ShopsService inventory access', () => {
  it('updates stock only for a variant belonging to the owner shop', async () => {
    const prisma = {
      shopMembership: { findUnique: jest.fn().mockResolvedValue({ role: 'OWNER' }) },
      productVariant: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'variant-1', stockQuantity: 12 })
      }
    };
    const service = new ShopsService(prisma as never);

    await expect(service.updateStock('owner-1', 'shop-1', 'variant-1', { stockQuantity: 12 }))
      .resolves.toMatchObject({ stockQuantity: 12 });
    expect(prisma.productVariant.updateMany).toHaveBeenCalledWith({
      where: { id: 'variant-1', product: { is: { shopId: 'shop-1' } } },
      data: { stockQuantity: 12 }
    });
  });

  it('grants a staff role only to an existing active account', async () => {
    const membership = { id: 'membership-1', role: 'PACKER' };
    const prisma = {
      shopMembership: {
        findUnique: jest.fn().mockResolvedValueOnce({ role: 'OWNER' }),
        create: jest.fn().mockResolvedValue(membership)
      },
      user: { findUnique: jest.fn().mockResolvedValue({ id: 'staff-1', isActive: true }) }
    };
    const service = new ShopsService(prisma as never);

    await expect(service.addStaff('owner-1', 'shop-1', {
      email: 'packer@example.test',
      role: 'PACKER'
    })).resolves.toBe(membership);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'packer@example.test' },
      select: { id: true, isActive: true }
    });
    expect(prisma.shopMembership.create).toHaveBeenCalledWith(expect.objectContaining({
      data: { userId: 'staff-1', shopId: 'shop-1', role: 'PACKER' }
    }));
  });

  it('rejects stock changes from a non-owner before touching inventory', async () => {
    const prisma = {
      shopMembership: { findUnique: jest.fn().mockResolvedValue({ role: 'STAFF' }) },
      productVariant: { updateMany: jest.fn() }
    };
    const service = new ShopsService(prisma as never);

    await expect(service.updateStock('staff-1', 'shop-1', 'variant-1', { stockQuantity: 12 }))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.productVariant.updateMany).not.toHaveBeenCalled();
  });

  it('hides a product with order history instead of deleting its purchase records', async () => {
    const prisma = {
      shopMembership: { findUnique: jest.fn().mockResolvedValue({ role: 'OWNER' }) },
      product: {
        findFirst: jest.fn().mockResolvedValue({ id: 'product-1' }),
        update: jest.fn().mockResolvedValue({})
      },
      orderItem: { count: jest.fn().mockResolvedValue(2) }
    };
    const service = new ShopsService(prisma as never);

    await expect(service.removeProduct('owner-1', 'shop-1', 'product-1'))
      .resolves.toEqual({ success: true, archived: true });
    expect(prisma.product.update).toHaveBeenCalledWith({
      where: { id: 'product-1' },
      data: { status: 'HIDDEN' }
    });
  });
});
