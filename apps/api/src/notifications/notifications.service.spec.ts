import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  it('persists and publishes order status notifications to the buyer', async () => {
    const notification = { id: 'notice-1', userId: 'buyer-1' };
    const prisma = {
      shopOrder: {
        findUnique: jest.fn().mockResolvedValue({
          orderId: 'order-1',
          order: { userId: 'buyer-1' }
        })
      },
      userNotification: {
        create: jest.fn().mockResolvedValue(notification)
      }
    };
    const realtime = { publishNotification: jest.fn() };
    const service = new NotificationsService(prisma as never, realtime as never);

    await service.notifyShopOrderStatus('shop-order-1', 'SHIPPED' as never);

    expect(prisma.userNotification.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ userId: 'buyer-1', orderId: 'order-1' })
    }));
    expect(realtime.publishNotification).toHaveBeenCalledWith('buyer-1', notification);
  });

  it('scopes read-state changes to the requesting user', async () => {
    const prisma = {
      userNotification: {
        findFirst: jest.fn().mockResolvedValue({ id: 'notice-1', readAt: null }),
        findFirstOrThrow: jest.fn().mockResolvedValue({ id: 'notice-1', readAt: new Date() }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 })
      }
    };
    const service = new NotificationsService(prisma as never, {} as never);

    await service.markRead('buyer-1', 'notice-1');

    expect(prisma.userNotification.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 'notice-1', userId: 'buyer-1' })
    }));
    expect(prisma.userNotification.findFirstOrThrow).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'notice-1', userId: 'buyer-1' }
    }));
  });

  it('rejects an attempt to mark another user’s notification as read', async () => {
    const prisma = {
      userNotification: {
        findFirst: jest.fn().mockResolvedValue(null),
        updateMany: jest.fn(),
        findFirstOrThrow: jest.fn()
      }
    };
    const service = new NotificationsService(prisma as never, {} as never);

    await expect(service.markRead('other-user', 'notice-1')).rejects.toMatchObject({ status: 404 });
    expect(prisma.userNotification.updateMany).not.toHaveBeenCalled();
    expect(prisma.userNotification.findFirstOrThrow).not.toHaveBeenCalled();
  });
});
