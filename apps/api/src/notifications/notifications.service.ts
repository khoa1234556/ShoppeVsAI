import { Injectable, NotFoundException } from '@nestjs/common';
import { NotificationType, PrismaClient, ShopOrderStatus } from '@prisma/client';
import { RealtimeGateway } from '../realtime/realtime.gateway';

const ORDER_STATUS_COPY: Partial<Record<ShopOrderStatus, { title: string; status: string }>> = {
  CONFIRMED: { title: 'Đơn hàng đã được xác nhận', status: 'đã xác nhận' },
  PACKED: { title: 'Đơn hàng đã được đóng gói', status: 'đã đóng gói' },
  SHIPPED: { title: 'Đơn hàng đang được giao', status: 'đang được giao' },
  DELIVERED: { title: 'Đơn hàng đã được giao', status: 'đã giao thành công' }
};

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly realtime: RealtimeGateway
  ) {}

  async listForUser(userId: string) {
    const [items, unreadCount] = await Promise.all([
      this.prisma.userNotification.findMany({
        where: { userId },
        include: { order: { select: { id: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 100
      }),
      this.prisma.userNotification.count({ where: { userId, readAt: null } })
    ]);
    return { items, unreadCount };
  }

  async markRead(userId: string, notificationId: string) {
    const notification = await this.prisma.userNotification.findFirst({
      where: { id: notificationId, userId },
      select: { id: true, readAt: true }
    });
    if (!notification) throw new NotFoundException('Không tìm thấy thông báo.');
    if (!notification.readAt) {
      await this.prisma.userNotification.updateMany({
        where: { id: notificationId, userId, readAt: null },
        data: { readAt: new Date() }
      });
    }
    return this.prisma.userNotification.findFirstOrThrow({
      where: { id: notificationId, userId },
      include: { order: { select: { id: true } } }
    });
  }

  async notifyShopOrderStatus(shopOrderId: string, status: ShopOrderStatus) {
    const copy = ORDER_STATUS_COPY[status];
    if (!copy) return null;
    const shopOrder = await this.prisma.shopOrder.findUnique({
      where: { id: shopOrderId },
      select: { orderId: true, order: { select: { userId: true } } }
    });
    if (!shopOrder) return null;
    const notification = await this.prisma.userNotification.create({
      data: {
        userId: shopOrder.order.userId,
        type: NotificationType.ORDER_STATUS,
        title: copy.title,
        body: `Đơn hàng ${shopOrder.orderId} ${copy.status}.`,
        orderId: shopOrder.orderId
      },
      include: { order: { select: { id: true } } }
    });
    this.realtime.publishNotification(shopOrder.order.userId, notification);
    return notification;
  }
}
