import { AddressesService } from './addresses.service';

describe('AddressesService', () => {
  it('sets the first saved address as the default', async () => {
    const transaction = {
      customerAddress: {
        count: jest.fn().mockResolvedValue(0),
        updateMany: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'address-1', isDefault: true })
      }
    };
    const prisma = {
      $transaction: jest.fn((run: (tx: typeof transaction) => Promise<unknown>) => run(transaction))
    };
    const service = new AddressesService(prisma as never);

    await expect(service.create('customer-1', {
      label: 'Nhà riêng',
      recipientName: 'Người nhận',
      recipientPhone: '0901234567',
      addressLine: '123 Đường A, Phường B',
      province: 'Hồ Chí Minh'
    })).resolves.toMatchObject({ isDefault: true });
    expect(transaction.customerAddress.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: 'customer-1', isDefault: true })
    });
  });
});
