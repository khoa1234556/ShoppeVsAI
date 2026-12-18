import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { PrismaClient } from '@prisma/client';
import { SessionPayload } from './auth.service';
import { SessionRevocationService } from './session-revocation.service';

export interface AuthenticatedRequest extends Request {
  user: SessionPayload;
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaClient,
    private readonly revocations: SessionRevocationService
  ) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = request.cookies?.shoppe_session;
    if (!token) throw new UnauthorizedException('Vui lòng đăng nhập.');
    let payload: SessionPayload;
    try {
      payload = await this.jwt.verifyAsync<SessionPayload>(token);
    } catch {
      throw new UnauthorizedException('Phiên đăng nhập hết hạn hoặc không hợp lệ.');
    }
    if (await this.revocations.isRevoked(token)) {
      throw new UnauthorizedException('Phiên đăng nhập đã được đăng xuất.');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { isActive: true }
    });
    if (!user?.isActive) throw new UnauthorizedException('Tài khoản đã bị vô hiệu hóa.');
    request.user = payload;
    return true;
  }
}
