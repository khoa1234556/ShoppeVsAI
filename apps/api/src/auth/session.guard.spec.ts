import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { SessionGuard } from './session.guard';

describe('SessionGuard', () => {
  it('rejects a valid session token for an inactive account', async () => {
    const request = { cookies: { shoppe_session: 'valid-token' } };
    const context = {
      switchToHttp: () => ({ getRequest: () => request })
    } as unknown as ExecutionContext;
    const jwt = { verifyAsync: jest.fn().mockResolvedValue({ sub: 'user-1' }) };
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue({ isActive: false }) } };
    const revocations = { isRevoked: jest.fn().mockResolvedValue(false) };
    const guard = new SessionGuard(jwt as never, prisma as never, revocations as never);

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a valid token after logout revokes it', async () => {
    const request = { cookies: { shoppe_session: 'revoked-token' } };
    const context = {
      switchToHttp: () => ({ getRequest: () => request })
    } as unknown as ExecutionContext;
    const jwt = { verifyAsync: jest.fn().mockResolvedValue({ sub: 'user-1' }) };
    const prisma = { user: { findUnique: jest.fn() } };
    const revocations = { isRevoked: jest.fn().mockResolvedValue(true) };
    const guard = new SessionGuard(jwt as never, prisma as never, revocations as never);

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });
});
