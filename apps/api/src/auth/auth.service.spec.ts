import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';

describe('AuthService workspace scope', () => {
  it('registers a customer with a normalized email and a hashed password', async () => {
    const user = {
      id: 'user-2',
      email: 'new@example.test',
      fullName: 'New Customer',
      memberships: []
    };
    const prisma = { user: { create: jest.fn().mockResolvedValue(user) } };
    const jwt = { signAsync: jest.fn().mockResolvedValue('session-token') };
    const service = new AuthService(prisma as never, jwt as unknown as JwtService);

    await expect(service.register(' New Customer ', 'NEW@example.test', 'password-123'))
      .resolves.toMatchObject({
        token: 'session-token',
        user: { email: 'new@example.test', fullName: 'New Customer', activeWorkspace: { role: 'CUSTOMER' } }
      });

    const createData = prisma.user.create.mock.calls[0][0].data;
    expect(createData).toMatchObject({ email: 'new@example.test', fullName: 'New Customer' });
    await expect(bcrypt.compare('password-123', createData.passwordHash)).resolves.toBe(true);
  });

  it('rejects switching to a shop without a membership', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'user-1',
          email: 'customer@demo.local',
          fullName: 'Demo',
          memberships: []
        })
      }
    };
    const service = new AuthService(prisma as never, {} as JwtService);

    await expect(
      service.switchWorkspace({ sub: 'user-1', workspaceId: null, workspaceRole: 'CUSTOMER' }, 'shop-2')
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('does not allow a social-only account to log in with a password', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'user-1',
          email: 'social@example.test',
          fullName: 'Social User',
          passwordHash: null,
          isActive: true,
          memberships: []
        })
      }
    };
    const service = new AuthService(prisma as never, {} as JwtService);

    await expect(service.login('social@example.test', 'password-123'))
      .rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('lets an authenticated social-only account set its first password', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({ id: 'user-1', isActive: true, passwordHash: null }),
        update: jest.fn().mockResolvedValue({})
      }
    };
    const service = new AuthService(prisma as never, {} as JwtService);

    await expect(service.changePassword('user-1', undefined, 'new-password-123')).resolves.toEqual({ success: true });
    const passwordHash = prisma.user.update.mock.calls[0][0].data.passwordHash;
    await expect(bcrypt.compare('new-password-123', passwordHash)).resolves.toBe(true);
  });

  it('requires the current password for password-backed accounts', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({ id: 'user-1', isActive: true, passwordHash: 'invalid-hash' }),
        update: jest.fn()
      }
    };
    const service = new AuthService(prisma as never, {} as JwtService);

    await expect(service.changePassword('user-1', undefined, 'new-password-123'))
      .rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('anonymizes a customer and retains completed order records', async () => {
    const transaction = {
      shopOrder: { count: jest.fn().mockResolvedValue(0) },
      user: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      order: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
      customerAddress: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      oAuthAccount: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      userNotification: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      chatThread: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      aiConversation: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      workspaceApplication: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) }
    };
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'user-1',
          isActive: true,
          isPlatformAdmin: false,
          isCourier: false,
          passwordHash: null,
          memberships: [],
          affiliateProfile: null
        })
      },
      $transaction: jest.fn((callback: (tx: typeof transaction) => Promise<unknown>) => callback(transaction))
    };
    const service = new AuthService(prisma as never, {} as JwtService);

    await expect(service.deleteAccount('user-1', undefined, 'XOA TAI KHOAN'))
      .resolves.toEqual({ success: true });

    expect(transaction.user.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'user-1', isActive: true },
      data: expect.objectContaining({ isActive: false, email: 'deleted-user-1@deleted.invalid' })
    }));
    expect(transaction.order.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: 'user-1' },
      data: expect.objectContaining({ recipientName: 'Đã ẩn danh', addressLine: 'Đã ẩn danh' })
    }));
  });

  it('keeps an account active when it still has orders in progress', async () => {
    const transaction = {
      shopOrder: { count: jest.fn().mockResolvedValue(1) },
      user: { updateMany: jest.fn() },
      order: { updateMany: jest.fn() }
    };
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'user-1',
          isActive: true,
          isPlatformAdmin: false,
          isCourier: false,
          passwordHash: null,
          memberships: [],
          affiliateProfile: null
        })
      },
      $transaction: jest.fn((callback: (tx: typeof transaction) => Promise<unknown>) => callback(transaction))
    };
    const service = new AuthService(prisma as never, {} as JwtService);

    await expect(service.deleteAccount('user-1', undefined, 'XOA TAI KHOAN'))
      .rejects.toThrow('đơn hàng đang xử lý');
    expect(transaction.user.updateMany).not.toHaveBeenCalled();
  });

  it('builds a Google authorization URL with the backend callback and CSRF state', () => {
    const previousClientId = process.env.GOOGLE_CLIENT_ID;
    const previousApiUrl = process.env.API_PUBLIC_URL;
    process.env.GOOGLE_CLIENT_ID = 'google-client-id';
    process.env.API_PUBLIC_URL = 'http://localhost:3000/api/v1';
    try {
      const service = new AuthService({} as never, {} as JwtService);
      const url = new URL(service.oauthAuthorizationUrl('google', 'state-token'));

      expect(url.origin).toBe('https://accounts.google.com');
      expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:3000/api/v1/auth/google/callback');
      expect(url.searchParams.get('state')).toBe('state-token');
      expect(url.searchParams.get('scope')).toContain('email');
    } finally {
      if (previousClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
      else process.env.GOOGLE_CLIENT_ID = previousClientId;
      if (previousApiUrl === undefined) delete process.env.API_PUBLIC_URL;
      else process.env.API_PUBLIC_URL = previousApiUrl;
    }
  });
});
