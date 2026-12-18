import {
  BadGatewayException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { MembershipRole, OAuthProvider, Prisma, PrismaClient, ShopOrderStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';

export interface SessionPayload {
  sub: string;
  workspaceId: string | null;
  workspaceRole: MembershipRole | 'CUSTOMER';
}

interface OAuthIdentity {
  id: string;
  email: string;
  fullName: string;
}

const userProfileInclude = {
  memberships: { include: { shop: true } },
  affiliateProfile: { select: { status: true } }
} satisfies Prisma.UserInclude;

type UserProfileData = Prisma.UserGetPayload<{ include: typeof userProfileInclude }>;

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaClient, private readonly jwt: JwtService) {}

  async register(fullName: string, email: string, password: string) {
    try {
      const user = await this.prisma.user.create({
        data: {
          fullName: fullName.trim(),
          email: email.toLowerCase(),
          passwordHash: await bcrypt.hash(password, 12)
        },
        include: userProfileInclude
      });
      const payload: SessionPayload = {
        sub: user.id,
        workspaceId: null,
        workspaceRole: 'CUSTOMER'
      };
      return {
        token: await this.signSession(payload),
        user: this.toUserResponse(user, payload)
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Email này đã được đăng ký.');
      }
      throw error;
    }
  }

  async login(email: string, password: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: userProfileInclude
    });
    if (!user || !user.isActive || !user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Email hoặc mật khẩu không chính xác.');
    }

    const firstMembership = user.memberships[0];
    const payload: SessionPayload = {
      sub: user.id,
      workspaceId: firstMembership?.shopId ?? null,
      workspaceRole: firstMembership?.role ?? 'CUSTOMER'
    };
    const token = await this.signSession(payload);
    return { token, user: this.toUserResponse(user, payload) };
  }

  oauthAuthorizationUrl(provider: 'google' | 'facebook', state: string) {
    const redirectUri = this.oauthRedirectUri(provider);
    const clientId = this.oauthClientId(provider);
    if (provider === 'google') {
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        state,
        prompt: 'select_account'
      }).toString();
      return url.toString();
    }

    const graphVersion = this.facebookGraphVersion();
    const url = new URL(`https://www.facebook.com/${graphVersion}/dialog/oauth`);
    url.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'email,public_profile',
      state
    }).toString();
    return url.toString();
  }

  async completeOAuth(provider: 'google' | 'facebook', code: string) {
    const identity = provider === 'google'
      ? await this.googleIdentity(code)
      : await this.facebookIdentity(code);
    const accountProvider = provider === 'google' ? OAuthProvider.GOOGLE : OAuthProvider.FACEBOOK;
    const account = await this.prisma.oAuthAccount.findUnique({
      where: { provider_providerUserId: { provider: accountProvider, providerUserId: identity.id } },
      include: { user: { include: userProfileInclude } }
    });
    if (account) {
      if (!account.user.isActive) throw new UnauthorizedException('Tài khoản đã bị vô hiệu hóa.');
      return this.createSession(account.user);
    }

    const existingEmail = await this.prisma.user.findUnique({ where: { email: identity.email } });
    if (existingEmail) {
      throw new ConflictException('Email đã có tài khoản. Hãy đăng nhập bằng mật khẩu để tiếp tục.');
    }

    try {
      const user = await this.prisma.$transaction(async (transaction) => {
        const created = await transaction.user.create({
          data: {
            email: identity.email,
            fullName: identity.fullName,
            passwordHash: null,
            oauthAccounts: {
              create: { provider: accountProvider, providerUserId: identity.id, email: identity.email }
            }
          },
          include: userProfileInclude
        });
        return created;
      });
      return this.createSession(user);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const racedAccount = await this.prisma.oAuthAccount.findUnique({
          where: { provider_providerUserId: { provider: accountProvider, providerUserId: identity.id } },
          include: { user: { include: userProfileInclude } }
        });
        if (racedAccount?.user.isActive) return this.createSession(racedAccount.user);
        const racedEmail = await this.prisma.user.findUnique({ where: { email: identity.email } });
        if (racedEmail) {
          throw new ConflictException('Email đã có tài khoản. Hãy đăng nhập bằng mật khẩu để tiếp tục.');
        }
        throw new ConflictException('Tài khoản OAuth đã được tạo đồng thời. Hãy thử đăng nhập lại.');
      }
      throw error;
    }
  }

  async getProfile(payload: SessionPayload) {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: userProfileInclude
    });
    if (!user || !user.isActive) throw new UnauthorizedException('Phiên đăng nhập không còn hợp lệ.');
    return this.toUserResponse(user, payload);
  }

  async switchWorkspace(payload: SessionPayload, workspaceId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: userProfileInclude
    });
    if (!user || !user.isActive) throw new UnauthorizedException('Phiên đăng nhập không còn hợp lệ.');

    let nextPayload: SessionPayload;
    if (workspaceId === 'customer') {
      nextPayload = { sub: user.id, workspaceId: null, workspaceRole: 'CUSTOMER' };
    } else {
      const membership = user.memberships.find((item) => item.shopId === workspaceId);
      if (!membership) throw new UnauthorizedException('Bạn không có quyền truy cập không gian này.');
      nextPayload = {
        sub: user.id,
        workspaceId: membership.shopId,
        workspaceRole: membership.role
      };
    }
    const token = await this.signSession(nextPayload);
    return { token, user: this.toUserResponse(user, nextPayload) };
  }

  async changePassword(userId: string, currentPassword: string | undefined, newPassword: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, isActive: true, passwordHash: true }
    });
    if (!user || !user.isActive) throw new UnauthorizedException('Phiên đăng nhập không còn hợp lệ.');
    if (user.passwordHash && (!currentPassword || !(await bcrypt.compare(currentPassword, user.passwordHash)))) {
      throw new UnauthorizedException('Mật khẩu hiện tại không chính xác.');
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await bcrypt.hash(newPassword, 12) }
    });
    return { success: true };
  }

  async deleteAccount(userId: string, currentPassword: string | undefined, confirmation: string) {
    if (confirmation !== 'XOA TAI KHOAN') {
      throw new UnauthorizedException('Nhập chính xác “XOA TAI KHOAN” để xác nhận.');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        memberships: { select: { id: true } },
        affiliateProfile: { select: { id: true } }
      }
    });
    if (!user || !user.isActive) throw new UnauthorizedException('Phiên đăng nhập không còn hợp lệ.');
    if (user.isPlatformAdmin || user.isCourier || user.memberships.length > 0 || user.affiliateProfile) {
      throw new ConflictException('Tài khoản đang có vai trò hoặc workspace nghiệp vụ. Hãy bàn giao và thu hồi quyền trước khi yêu cầu xóa.');
    }
    if (user.passwordHash && (
      !currentPassword || !(await bcrypt.compare(currentPassword, user.passwordHash))
    )) {
      throw new UnauthorizedException('Mật khẩu hiện tại không chính xác.');
    }

    await this.prisma.$transaction(async (transaction) => {
      const activeOrders = await transaction.shopOrder.count({
        where: {
          order: { is: { userId } },
          status: { notIn: [ShopOrderStatus.DELIVERED, ShopOrderStatus.CANCELLED] }
        }
      });
      if (activeOrders > 0) {
        throw new ConflictException('Không thể xóa tài khoản khi vẫn còn đơn hàng đang xử lý.');
      }
      const deactivated = await transaction.user.updateMany({
        where: { id: userId, isActive: true },
        data: {
          email: `deleted-${userId}@deleted.invalid`,
          fullName: 'Tài khoản đã xóa',
          passwordHash: null,
          avatarUrl: null,
          isActive: false
        }
      });
      if (deactivated.count !== 1) throw new UnauthorizedException('Tài khoản đã bị vô hiệu hóa.');

      await transaction.order.updateMany({
        where: { userId },
        data: {
          recipientName: 'Đã ẩn danh',
          recipientPhone: 'Đã ẩn danh',
          addressLine: 'Đã ẩn danh',
          province: 'Đã ẩn danh'
        }
      });
      await transaction.customerAddress.deleteMany({ where: { userId } });
      await transaction.oAuthAccount.deleteMany({ where: { userId } });
      await transaction.userNotification.deleteMany({ where: { userId } });
      await transaction.chatThread.deleteMany({ where: { buyerId: userId } });
      await transaction.aiConversation.deleteMany({ where: { userId } });
      await transaction.workspaceApplication.deleteMany({ where: { userId } });
    });
    return { success: true };
  }

  updateAvatar(userId: string, avatarUrl: string) {
    return this.prisma.user.update({
      where: { id: userId },
      data: { avatarUrl }
    });
  }

  private toUserResponse(user: UserProfileData, active: SessionPayload) {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      avatarUrl: user.avatarUrl,
      hasPassword: Boolean(user.passwordHash),
      isPlatformAdmin: user.isPlatformAdmin,
      isCourier: user.isCourier,
      affiliateStatus: user.affiliateProfile?.status ?? null,
      activeWorkspace: {
        id: active.workspaceId ?? 'customer',
        role: active.workspaceRole
      },
      workspaces: [
        { id: 'customer', name: 'Khách hàng', role: 'CUSTOMER' as const },
        ...user.memberships.map((membership) => ({
          id: membership.shop.id,
          name: membership.shop.name,
          role: membership.role
        }))
      ]
    };
  }

  private signSession(payload: SessionPayload) {
    return this.jwt.signAsync({ ...payload, jti: randomUUID() });
  }

  private async createSession(user: UserProfileData) {
    const payload: SessionPayload = {
      sub: user.id,
      workspaceId: null,
      workspaceRole: 'CUSTOMER'
    };
    return {
      token: await this.signSession(payload),
      user: this.toUserResponse(user, payload)
    };
  }

  private async googleIdentity(code: string) {
    const clientId = this.oauthClientId('google');
    const clientSecret = this.requiredOAuthSetting('GOOGLE_CLIENT_SECRET');
    const token = await this.exchangeCode('https://oauth2.googleapis.com/token', {
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: this.oauthRedirectUri('google'),
      grant_type: 'authorization_code'
    });
    if (typeof token.id_token !== 'string') throw new BadGatewayException('Google không trả id_token.');
    const verified = await this.fetchJson(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token.id_token)}`
    );
    if (
      verified.aud !== clientId
      || !['accounts.google.com', 'https://accounts.google.com'].includes(String(verified.iss))
      || verified.email_verified !== 'true'
      || typeof verified.sub !== 'string'
      || typeof verified.email !== 'string'
    ) {
      throw new UnauthorizedException('Không xác thực được tài khoản Google.');
    }
    return this.normalizeOAuthIdentity(
      verified.sub,
      verified.email,
      typeof verified.name === 'string' ? verified.name : verified.email.split('@')[0]
    );
  }

  private async facebookIdentity(code: string) {
    const appId = this.oauthClientId('facebook');
    const appSecret = this.requiredOAuthSetting('FACEBOOK_APP_SECRET');
    const graphVersion = this.facebookGraphVersion();
    const token = await this.exchangeCode(
      `https://graph.facebook.com/${graphVersion}/oauth/access_token`,
      {
        code,
        client_id: appId,
        client_secret: appSecret,
        redirect_uri: this.oauthRedirectUri('facebook')
      }
    );
    if (typeof token.access_token !== 'string') throw new BadGatewayException('Facebook không trả access_token.');
    const debugUrl = new URL(`https://graph.facebook.com/${graphVersion}/debug_token`);
    debugUrl.search = new URLSearchParams({
      input_token: token.access_token,
      access_token: `${appId}|${appSecret}`
    }).toString();
    const debug = await this.fetchJson(debugUrl.toString());
    const debugData = isRecord(debug.data) ? debug.data : undefined;
    if (debugData?.is_valid !== true || debugData.app_id !== appId || typeof debugData.user_id !== 'string') {
      throw new UnauthorizedException('Không xác thực được phiên đăng nhập Facebook.');
    }
    const profileUrl = new URL(`https://graph.facebook.com/${graphVersion}/me`);
    profileUrl.search = new URLSearchParams({
      fields: 'id,name,email',
      access_token: token.access_token
    }).toString();
    const profile = await this.fetchJson(profileUrl.toString());
    if (profile.id !== debugData.user_id || typeof profile.email !== 'string') {
      throw new UnauthorizedException('Facebook không cung cấp email hợp lệ cho tài khoản này.');
    }
    return this.normalizeOAuthIdentity(
      profile.id,
      profile.email,
      typeof profile.name === 'string' ? profile.name : profile.email.split('@')[0]
    );
  }

  private async exchangeCode(url: string, values: Record<string, string>) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(values),
      signal: AbortSignal.timeout(10000)
    }).catch(() => {
      throw new BadGatewayException('Không kết nối được nhà cung cấp đăng nhập.');
    });
    return this.readOAuthResponse(response);
  }

  private async fetchJson(url: string) {
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) }).catch(() => {
      throw new BadGatewayException('Không kết nối được nhà cung cấp đăng nhập.');
    });
    return this.readOAuthResponse(response);
  }

  private async readOAuthResponse(response: Response): Promise<Record<string, unknown>> {
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new BadGatewayException('Nhà cung cấp đăng nhập trả dữ liệu không hợp lệ.');
    }
    if (!response.ok || !isRecord(payload)) {
      throw new BadGatewayException('Nhà cung cấp đăng nhập từ chối yêu cầu.');
    }
    return payload;
  }

  private oauthClientId(provider: 'google' | 'facebook') {
    return this.requiredOAuthSetting(provider === 'google' ? 'GOOGLE_CLIENT_ID' : 'FACEBOOK_APP_ID');
  }

  private oauthRedirectUri(provider: 'google' | 'facebook') {
    const base = process.env.API_PUBLIC_URL ?? 'http://localhost:3000/api/v1';
    let baseUrl: URL;
    try {
      baseUrl = new URL(base);
    } catch {
      throw new ServiceUnavailableException('API_PUBLIC_URL không phải URL hợp lệ.');
    }
    if (!['http:', 'https:'].includes(baseUrl.protocol) || baseUrl.username || baseUrl.password) {
      throw new ServiceUnavailableException('API_PUBLIC_URL phải là HTTP(S) URL không chứa thông tin đăng nhập.');
    }
    const url = new URL(`/api/v1/auth/${provider}/callback`, baseUrl.origin);
    if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') {
      throw new ServiceUnavailableException('OAuth production phải sử dụng HTTPS.');
    }
    return url.toString();
  }

  private facebookGraphVersion() {
    const version = this.requiredOAuthSetting('FACEBOOK_GRAPH_VERSION');
    if (!/^v\d+\.\d+$/.test(version)) {
      throw new ServiceUnavailableException('FACEBOOK_GRAPH_VERSION phải có dạng vXX.X.');
    }
    return version;
  }

  private requiredOAuthSetting(name: string) {
    const value = process.env[name]?.trim();
    if (!value) throw new ServiceUnavailableException(`Chưa cấu hình ${name}.`);
    return value;
  }

  private normalizeOAuthIdentity(id: string, email: string, fullName: string): OAuthIdentity {
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedId = id.trim();
    if (!normalizedId || !normalizedEmail || normalizedEmail.length > 191) {
      throw new UnauthorizedException('Nhà cung cấp không trả định danh hoặc email hợp lệ.');
    }
    return {
      id: normalizedId,
      email: normalizedEmail,
      fullName: (fullName.trim() || normalizedEmail.split('@')[0]).slice(0, 120)
    };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
