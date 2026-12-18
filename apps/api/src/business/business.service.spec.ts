import { VoucherPackagePurchaseStatus, WorkspaceApplicationStatus } from '@prisma/client';
import { ConflictException } from '@nestjs/common';
import { BusinessService } from './business.service';

describe('BusinessService', () => {
  it('returns the voucher balance only to the shop owner and defaults an absent wallet to zero', async () => {
    const prisma = {
      shopMembership: { findUnique: jest.fn().mockResolvedValueOnce({ role: 'OWNER' }).mockResolvedValueOnce(null) },
      voucherWallet: { findUnique: jest.fn().mockResolvedValue(null) }
    };
    const service = new BusinessService(prisma as never);

    await expect(service.shopVoucherBalance('owner', 'shop-1'))
      .resolves.toEqual({ remainingUses: 0, remainingBudgetVnd: 0 });
    await expect(service.shopVoucherBalance('outsider', 'shop-1')).rejects.toMatchObject({ status: 404 });
    expect(prisma.voucherWallet.findUnique).toHaveBeenCalledTimes(1);
  });

  it('grants a voucher package wallet only once when payment confirmation is repeated', async () => {
    const purchase = {
      id: 'purchase-1',
      shopId: 'shop-1',
      status: VoucherPackagePurchaseStatus.PENDING,
      package: {
        id: 'package-1',
        name: 'Gói demo',
        purchasePriceVnd: 100000,
        voucherUses: 10,
        discountBudgetVnd: 200000
      }
    };
    let status: VoucherPackagePurchaseStatus = VoucherPackagePurchaseStatus.PENDING;
    const transaction = {
      voucherPackagePurchase: {
        findUnique: jest.fn().mockImplementation(() => Promise.resolve({ ...purchase, status })),
        updateMany: jest.fn().mockImplementation(() => {
          if (status !== VoucherPackagePurchaseStatus.PENDING) return Promise.resolve({ count: 0 });
          status = VoucherPackagePurchaseStatus.PAID;
          return Promise.resolve({ count: 1 });
        }),
        findUniqueOrThrow: jest.fn().mockImplementation(() => Promise.resolve({
          ...purchase,
          status: VoucherPackagePurchaseStatus.PAID
        }))
      },
      voucherWallet: { upsert: jest.fn().mockResolvedValue({}) },
      ledgerEntry: { create: jest.fn().mockResolvedValue({}) }
    };
    const prisma = {
      $transaction: jest.fn((run: (tx: typeof transaction) => Promise<unknown>) => run(transaction))
    };
    const service = new BusinessService(prisma as never);

    await expect(service.confirmVoucherPackagePurchase('purchase-1'))
      .resolves.toMatchObject({ status: VoucherPackagePurchaseStatus.PAID });
    await expect(service.confirmVoucherPackagePurchase('purchase-1'))
      .resolves.toMatchObject({ status: VoucherPackagePurchaseStatus.PAID });

    expect(transaction.voucherPackagePurchase.updateMany).toHaveBeenCalledWith({
      where: { id: 'purchase-1', status: VoucherPackagePurchaseStatus.PENDING },
      data: { status: VoucherPackagePurchaseStatus.PAID, confirmedAt: expect.any(Date) }
    });
    expect(transaction.voucherWallet.upsert).toHaveBeenCalledTimes(1);
    expect(transaction.ledgerEntry.create).toHaveBeenCalledTimes(1);
  });

  it('rejects duplicate pending applications of the same kind', async () => {
    const prisma = {
      workspaceApplication: {
        findFirst: jest.fn().mockResolvedValue({ id: 'application-1', status: 'PENDING' }),
        create: jest.fn()
      }
    };
    const service = new BusinessService(prisma as never);

    await expect(service.submitWorkspaceApplication('user-1', {
      type: 'SELLER',
      shopName: 'Cửa hàng',
      contactPhone: '0901234567'
    })).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.workspaceApplication.create).not.toHaveBeenCalled();
  });

  it('creates a seller workspace only once when approval is repeated', async () => {
    let status: WorkspaceApplicationStatus = WorkspaceApplicationStatus.PENDING;
    const transaction = {
      workspaceApplication: {
        findUnique: jest.fn().mockImplementation(() => Promise.resolve({
          id: 'application-1',
          userId: 'user-1',
          type: 'SELLER',
          status,
          payload: { shopName: 'Cửa hàng', contactPhone: '0901234567' },
          user: { id: 'user-1', fullName: 'Người bán' }
        })),
        updateMany: jest.fn().mockImplementation(() => {
          if (status !== WorkspaceApplicationStatus.PENDING) return Promise.resolve({ count: 0 });
          status = WorkspaceApplicationStatus.APPROVED;
          return Promise.resolve({ count: 1 });
        }),
        update: jest.fn().mockResolvedValue({
          id: 'application-1',
          userId: 'user-1',
          status: WorkspaceApplicationStatus.APPROVED,
          user: { id: 'user-1', fullName: 'Người bán' }
        }),
        findUniqueOrThrow: jest.fn()
      },
      shop: { create: jest.fn().mockResolvedValue({ id: 'shop-1' }) },
      affiliateProfile: { upsert: jest.fn() },
      userNotification: { create: jest.fn().mockResolvedValue({ id: 'notification-1' }) }
    };
    const prisma = {
      $transaction: jest.fn((run: (tx: typeof transaction) => Promise<unknown>) => run(transaction))
    };
    const service = new BusinessService(prisma as never);

    await service.decideWorkspaceApplication('admin-1', 'application-1', { status: 'APPROVED' });
    await service.decideWorkspaceApplication('admin-1', 'application-1', { status: 'APPROVED' });

    expect(transaction.shop.create).toHaveBeenCalledTimes(1);
    expect(transaction.workspaceApplication.updateMany).toHaveBeenCalledTimes(1);
    expect(transaction.userNotification.create).toHaveBeenCalledTimes(1);
  });

  it('hides an admin-managed product that is referenced by order history', async () => {
    const prisma = {
      product: {
        findUnique: jest.fn().mockResolvedValue({ id: 'product-1' }),
        update: jest.fn().mockResolvedValue({ id: 'product-1', status: 'HIDDEN' }),
        delete: jest.fn()
      },
      orderItem: { count: jest.fn().mockResolvedValue(1) }
    };
    const service = new BusinessService(prisma as never);

    await expect(service.removeAdminProduct('product-1')).resolves.toEqual({
      success: true,
      archived: true
    });
    expect(prisma.product.update).toHaveBeenCalledWith({
      where: { id: 'product-1' },
      data: { status: 'HIDDEN' }
    });
    expect(prisma.product.delete).not.toHaveBeenCalled();
  });
});
