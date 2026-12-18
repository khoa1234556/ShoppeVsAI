import { JwtService } from '@nestjs/jwt';
import { SessionRevocationService } from './session-revocation.service';

describe('SessionRevocationService', () => {
  it('stores only a token hash and its expiry when logging out', async () => {
    const expiresAt = Math.floor(Date.now() / 1000) + 3600;
    const jwt = { verifyAsync: jest.fn().mockResolvedValue({ exp: expiresAt }) };
    const prisma = {
      revokedSession: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        upsert: jest.fn().mockResolvedValue({})
      }
    };
    const service = new SessionRevocationService(jwt as unknown as JwtService, prisma as never);
    const listener = jest.fn();
    service.onRevoked(listener);

    await service.revoke('session-token');

    const hash = service.tokenHash('session-token');
    expect(hash).not.toContain('session-token');
    expect(prisma.revokedSession.upsert).toHaveBeenCalledWith({
      where: { tokenHash: hash },
      update: {},
      create: { tokenHash: hash, expiresAt: new Date(expiresAt * 1000) }
    });
    expect(listener).toHaveBeenCalledWith(hash);
  });

  it('does not store an invalid token', async () => {
    const jwt = { verifyAsync: jest.fn().mockRejectedValue(new Error('invalid')) };
    const prisma = { revokedSession: { upsert: jest.fn() } };
    const service = new SessionRevocationService(jwt as unknown as JwtService, prisma as never);

    await service.revoke('invalid-token');
    expect(prisma.revokedSession.upsert).not.toHaveBeenCalled();
  });
});
