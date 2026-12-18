import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { AuthenticatedRequest } from '../auth/session.guard';

@Injectable()
export class PlatformAdminGuard implements CanActivate {
  constructor(private readonly prisma: PrismaClient) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = await this.prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { isPlatformAdmin: true, isActive: true }
    });
    if (!user?.isActive || !user.isPlatformAdmin) {
      throw new ForbiddenException('Chức năng này chỉ dành cho quản trị viên nền tảng.');
    }
    return true;
  }
}
