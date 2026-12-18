import { MembershipRole, PrismaClient } from '@prisma/client';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer
} from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import type { Server, Socket } from 'socket.io';
import type { SessionPayload } from '../auth/auth.service';
import { SessionRevocationService } from '../auth/session-revocation.service';

const SHOP_CHAT_ROLES: readonly MembershipRole[] = [MembershipRole.OWNER, MembershipRole.CONSULTANT];

@WebSocketGateway({
  cors: {
    origin: process.env.WEB_ORIGIN ?? 'http://localhost:5173',
    credentials: true
  }
})
export class RealtimeGateway implements OnGatewayInit {
  @WebSocketServer()
  private server!: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaClient,
    private readonly revocations: SessionRevocationService
  ) {}

  afterInit(server: Server) {
    this.revocations.onRevoked((tokenHash) => {
      for (const client of server.sockets.sockets.values()) {
        if (client.data.sessionTokenHash === tokenHash) client.disconnect(true);
      }
    });
    server.use((client, next) => {
      void this.authenticate(client)
        .then(() => next())
        .catch(() => next(new Error('Unauthorized')));
    });
  }

  private async authenticate(client: Socket) {
    const token = readCookie(client.handshake.headers.cookie, 'shoppe_session');
    if (!token) throw new Error('Unauthorized');
    const session = await this.jwt.verifyAsync<SessionPayload>(token);
    if (await this.revocations.isRevoked(token)) throw new Error('Unauthorized');
    const user = await this.prisma.user.findFirst({
      where: { id: session.sub, isActive: true },
      select: { id: true }
    });
    if (!user) throw new Error('Unauthorized');
    client.data.userId = user.id;
    client.data.sessionTokenHash = this.revocations.tokenHash(token);
    await client.join(userRoom(user.id));
  }

  @SubscribeMessage('chat:join-thread')
  async joinThread(@ConnectedSocket() client: Socket, @MessageBody() threadId: unknown) {
    const userId = client.data.userId as string | undefined;
    if (!userId || typeof threadId !== 'string' || !threadId) return { ok: false };
    const thread = await this.prisma.chatThread.findUnique({
      where: { id: threadId },
      select: { id: true, buyerId: true, shopId: true }
    });
    if (!thread) return { ok: false };
    if (thread.buyerId !== userId && !(await this.canReceiveShopChat(userId, thread.shopId))) {
      return { ok: false };
    }
    await client.join(threadRoom(thread.id));
    return { ok: true };
  }

  @SubscribeMessage('chat:join-shop')
  async joinShop(@ConnectedSocket() client: Socket, @MessageBody() shopId: unknown) {
    const userId = client.data.userId as string | undefined;
    if (!userId || typeof shopId !== 'string' || !shopId) return { ok: false };
    if (!(await this.canReceiveShopChat(userId, shopId))) return { ok: false };
    await client.join(shopRoom(shopId));
    return { ok: true };
  }

  publishChatMessage(buyerId: string, shopId: string, threadId: string, message: unknown) {
    const payload = { threadId, message };
    this.server
      ?.to(threadRoom(threadId))
      .to(userRoom(buyerId))
      .to(shopRoom(shopId))
      .emit('chat:message', payload);
  }

  publishChatMessageDeleted(buyerId: string, shopId: string, threadId: string, messageId: string) {
    const payload = { threadId, deletedMessageId: messageId };
    this.server
      ?.to(threadRoom(threadId))
      .to(userRoom(buyerId))
      .to(shopRoom(shopId))
      .emit('chat:message-deleted', payload);
  }

  publishNotification(userId: string, notification: unknown) {
    this.serverEmit(userRoom(userId), 'notification:new', notification);
  }

  private serverEmit(room: string, event: string, payload: unknown) {
    this.server?.to(room).emit(event, payload);
  }

  private async canReceiveShopChat(userId: string, shopId: string) {
    const membership = await this.prisma.shopMembership.findUnique({
      where: { userId_shopId: { userId, shopId } },
      select: { role: true }
    });
    return Boolean(membership && SHOP_CHAT_ROLES.includes(membership.role));
  }

}

function userRoom(userId: string) {
  return `user:${userId}`;
}

function shopRoom(shopId: string) {
  return `shop:${shopId}`;
}

function threadRoom(threadId: string) {
  return `thread:${threadId}`;
}

function readCookie(header: string | undefined, name: string) {
  const prefix = `${name}=`;
  const value = header?.split(';').map((part) => part.trim()).find((part) => part.startsWith(prefix));
  if (!value) return null;
  try {
    return decodeURIComponent(value.slice(prefix.length));
  } catch {
    return null;
  }
}
