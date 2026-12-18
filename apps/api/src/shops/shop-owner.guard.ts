import { CanActivate, ExecutionContext, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { AuthenticatedRequest } from '../auth/session.guard';

@Injectable()
export class ShopOwnerGuard implements CanActivate {
  constructor(private readonly prisma: PrismaClient) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const shopId = request.params.shopId as string;
    const membership = await this.prisma.shopMembership.findUnique({
      where: { userId_shopId: { userId: request.user.sub, shopId } },
      select: { role: true }
    });
    if (!membership) throw new NotFoundException('Không tìm thấy cửa hàng trong phạm vi tài khoản.');
    if (membership.role !== 'OWNER') {
      throw new ForbiddenException('Chỉ chủ cửa hàng được tải ảnh và video sản phẩm lên.');
    }
    return true;
  }
}
