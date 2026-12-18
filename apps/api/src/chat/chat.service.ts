import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException
} from '@nestjs/common';
import { ChatSenderRole, MembershipRole, PrismaClient, ShopStatus } from '@prisma/client';
import { ChatMessageDto, OpenChatThreadDto } from './chat.dto';
import { RealtimeGateway } from '../realtime/realtime.gateway';

const SHOP_CHAT_ROLES: readonly MembershipRole[] = [MembershipRole.OWNER, MembershipRole.CONSULTANT];
const MAX_AI_QUESTIONS = 8;

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaClient,
    @Optional() private readonly realtime?: RealtimeGateway
  ) {}

  assistantStatus() {
    return {
      enabled: Boolean(process.env.N8N_CHAT_WEBHOOK_URL && process.env.N8N_CHAT_WEBHOOK_SECRET)
    };
  }

  async openThread(buyerId: string, input: OpenChatThreadDto) {
    const shop = await this.prisma.shop.findFirst({
      where: {
        id: input.shopId,
        status: ShopStatus.APPROVED,
        ...(input.productId
          ? {
              products: {
                some: { id: input.productId, status: 'ACTIVE' }
              }
            }
          : {})
      },
      select: { id: true }
    });
    if (!shop) throw new NotFoundException('Không tìm thấy cửa hàng hoặc sản phẩm đang bán.');

    let context: { contextProductId: string; contextSku: string | null } | undefined;
    if (input.productId) {
      const product = await this.prisma.product.findFirst({
        where: { id: input.productId, shopId: shop.id, status: 'ACTIVE' },
        select: {
          id: true,
          variants: { select: { sku: true }, orderBy: { createdAt: 'asc' } }
        }
      });
      if (!product) throw new NotFoundException('Không tìm thấy sản phẩm đang bán.');
      const variant = input.sku
        ? product.variants.find((item) => item.sku === input.sku)
        : product.variants[0];
      if (input.sku && !variant) throw new NotFoundException('SKU không thuộc sản phẩm đang được hỏi.');
      context = { contextProductId: product.id, contextSku: variant?.sku ?? null };
    }

    return this.prisma.chatThread.upsert({
      where: { buyerId_shopId: { buyerId, shopId: shop.id } },
      update: context ?? {},
      create: { buyerId, shopId: shop.id, ...context },
      include: {
        shop: { select: { id: true, name: true } },
        contextProduct: { select: { id: true, name: true } },
        messages: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
          include: { sender: { select: { id: true, fullName: true } } }
        }
      }
    });
  }

  listBuyerThreads(buyerId: string) {
    return this.prisma.chatThread.findMany({
      where: { buyerId },
      include: {
        shop: { select: { id: true, name: true } },
        contextProduct: { select: { id: true, name: true } },
        messages: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
          include: { sender: { select: { id: true, fullName: true } } }
        }
      },
      orderBy: { updatedAt: 'desc' }
    });
  }

  async listShopThreads(userId: string, shopId: string) {
    await this.assertShopChatRole(userId, shopId);
    return this.prisma.chatThread.findMany({
      where: { shopId },
      include: {
        buyer: { select: { id: true, fullName: true } },
        shop: { select: { id: true, name: true } },
        contextProduct: { select: { id: true, name: true } },
        messages: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
          include: { sender: { select: { id: true, fullName: true } } }
        }
      },
      orderBy: { updatedAt: 'desc' }
    });
  }

  async messages(userId: string, threadId: string) {
    const thread = await this.findAccessibleThread(userId, threadId);
    if (thread.buyerId !== userId) await this.assertShopChatRole(userId, thread.shopId);
    const messages = await this.prisma.chatMessage.findMany({
      where: { threadId },
      include: { sender: { select: { id: true, fullName: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100
    });
    return messages.reverse();
  }

  async deleteMessage(userId: string, threadId: string, messageId: string) {
    const thread = await this.findAccessibleThread(userId, threadId);
    if (thread.buyerId !== userId) await this.assertShopChatRole(userId, thread.shopId);

    const deleted = await this.prisma.$transaction(async (transaction) => {
      const result = await transaction.chatMessage.deleteMany({
        where: { id: messageId, threadId, senderId: userId }
      });
      if (result.count === 0) return false;
      await transaction.chatThread.update({ where: { id: threadId }, data: { updatedAt: new Date() } });
      return true;
    });
    if (!deleted) throw new NotFoundException('Không tìm thấy tin nhắn trong cuộc trò chuyện.');
    this.realtime?.publishChatMessageDeleted(thread.buyerId, thread.shopId, threadId, messageId);
    return { success: true };
  }

  async sendMessage(userId: string, threadId: string, input: ChatMessageDto) {
    const thread = await this.findAccessibleThread(userId, threadId);
    const senderRole = thread.buyerId === userId
      ? ChatSenderRole.BUYER
      : await this.assertShopChatRole(userId, thread.shopId).then(() => ChatSenderRole.SHOP);
    const body = input.body.trim();
    if (!body) throw new BadRequestException('Tin nhắn không được để trống.');

    const message = await this.prisma.$transaction(async (transaction) => {
      const message = await transaction.chatMessage.create({
        data: { threadId, senderId: userId, senderRole, body },
        include: { sender: { select: { id: true, fullName: true } } }
      });
      await transaction.chatThread.update({
        where: { id: threadId },
        data: { updatedAt: new Date() }
      });
      return message;
    });
    this.realtime?.publishChatMessage(thread.buyerId, thread.shopId, threadId, message);
    return message;
  }

  async askAssistant(userId: string, threadId: string, input: ChatMessageDto) {
    const thread = await this.findAccessibleThread(userId, threadId);
    if (thread.buyerId !== userId) throw new ForbiddenException('Chỉ người mua trong cuộc trò chuyện mới được hỏi trợ lý.');
    const question = input.body.trim();
    if (!question) throw new BadRequestException('Nhập câu hỏi trước khi gửi.');

    const webhookUrl = this.getAssistantWebhookUrl();
    const secret = process.env.N8N_CHAT_WEBHOOK_SECRET;
    if (!webhookUrl || !secret) {
      throw new ServiceUnavailableException('Chatbot chưa được cấu hình. Hãy thiết lập N8N_CHAT_WEBHOOK_URL và N8N_CHAT_WEBHOOK_SECRET.');
    }
    const product = thread.contextProduct
      ? {
          id: thread.contextProduct.id,
          name: thread.contextProduct.name,
          sku: thread.contextSku,
          url: this.productUrl(thread.contextProduct.id)
        }
      : null;

    let response: Response;
    try {
      response = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `${secret}`
        },
        body: JSON.stringify({
          action: 'buyer_question',
          question,
          shop: { id: thread.shopId, name: thread.shop.name },
          productId: thread.contextProduct?.id ?? null,
          sku: thread.contextSku,
          product
        }),
        signal: AbortSignal.timeout(15000)
      });
    } catch {
      throw new BadGatewayException('Không kết nối được chatbot n8n. Tin nhắn chưa được gửi.');
    }

    if (!response.ok) throw new BadGatewayException(`Chatbot n8n phản hồi lỗi HTTP ${response.status}.`);
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new BadGatewayException('Chatbot n8n phải trả JSON có trường reply.');
    }
    if (!isRecord(payload) || typeof payload.reply !== 'string') {
      throw new BadGatewayException('Chatbot n8n phải trả JSON có trường reply dạng chuỗi.');
    }
    const reply = payload.reply.trim();
    if (!reply || reply.length > 2000) {
      throw new BadGatewayException('Câu trả lời chatbot phải có từ 1 đến 2.000 ký tự.');
    }

    const messages = await this.prisma.$transaction(async (transaction) => {
      const buyerMessage = await transaction.chatMessage.create({
        data: { threadId, senderId: userId, senderRole: ChatSenderRole.BUYER, body: question },
        include: { sender: { select: { id: true, fullName: true } } }
      });
      const botMessage = await transaction.chatMessage.create({
        data: { threadId, senderRole: ChatSenderRole.BOT, body: reply },
        include: { sender: { select: { id: true, fullName: true } } }
      });
      await transaction.chatThread.update({
        where: { id: threadId },
        data: { updatedAt: new Date() }
      });
      return [buyerMessage, botMessage];
    });
    for (const message of messages) {
      this.realtime?.publishChatMessage(thread.buyerId, thread.shopId, threadId, message);
    }
    return messages;
  }

  listAiConversations(userId: string) {
    return this.prisma.aiConversation.findMany({
      where: { userId },
      include: {
        messages: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1
        }
      },
      orderBy: { updatedAt: 'desc' }
    });
  }

  createAiConversation(userId: string) {
    return this.prisma.aiConversation.create({
      data: { userId },
      include: { messages: true }
    });
  }

  async aiMessages(userId: string, conversationId: string) {
    const conversation = await this.prisma.aiConversation.findFirst({
      where: { id: conversationId, userId },
      select: { id: true }
    });
    if (!conversation) throw new NotFoundException('Không tìm thấy cuộc trò chuyện AI.');
    const messages = await this.prisma.aiMessage.findMany({
      where: { conversationId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100
    });
    return messages.reverse();
  }

  async deleteAiConversation(userId: string, conversationId: string) {
    const deleted = await this.prisma.aiConversation.deleteMany({
      where: { id: conversationId, userId }
    });
    if (deleted.count === 0) throw new NotFoundException('Không tìm thấy cuộc trò chuyện AI.');
    return { success: true };
  }

  async sendAiMessage(userId: string, conversationId: string, input: ChatMessageDto) {
    const question = input.body.trim();
    if (!question) throw new BadRequestException('Nhập câu hỏi trước khi gửi.');
    const conversation = await this.prisma.aiConversation.findFirst({
      where: { id: conversationId, userId },
      select: { id: true, title: true }
    });
    if (!conversation) throw new NotFoundException('Không tìm thấy cuộc trò chuyện AI.');
    let productContext: {
      id: string;
      name: string;
      sku: string | null;
      variantName: string | null;
      priceVnd: number | null;
      stockQuantity: number | null;
      shop: { id: string; name: string };
    } | null = null;
    if (input.sku && !input.productId) {
      throw new BadRequestException('SKU cần đi kèm mã sản phẩm.');
    }
    if (input.productId) {
      const product = await this.prisma.product.findFirst({
        where: {
          id: input.productId,
          status: 'ACTIVE',
          shop: { is: { status: ShopStatus.APPROVED } }
        },
        select: {
          id: true,
          name: true,
          shop: { select: { id: true, name: true } },
          variants: {
            where: input.sku ? { sku: input.sku } : undefined,
            orderBy: { createdAt: 'asc' },
            take: 1,
            select: { sku: true, name: true, priceVnd: true, stockQuantity: true }
          }
        }
      });
      if (!product) throw new NotFoundException('Không tìm thấy sản phẩm đang bán.');
      if (input.sku && product.variants.length === 0) {
        throw new NotFoundException('SKU không thuộc sản phẩm đang được hỏi.');
      }
      const variant = product.variants[0];
      productContext = {
        id: product.id,
        name: product.name,
        sku: variant?.sku ?? null,
        variantName: variant?.name ?? null,
        priceVnd: variant?.priceVnd ?? null,
        stockQuantity: variant?.stockQuantity ?? null,
        shop: product.shop
      };
    }

    const webhookUrl = this.getAssistantWebhookUrl();
    const secret = process.env.N8N_CHAT_WEBHOOK_SECRET;
    if (!webhookUrl || !secret) {
      throw new ServiceUnavailableException('Chat AI chưa được cấu hình. Hãy thiết lập N8N_CHAT_WEBHOOK_URL và N8N_CHAT_WEBHOOK_SECRET.');
    }

    const history = await this.prisma.aiMessage.findMany({
      where: { conversationId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 20,
      select: { role: true, body: true }
    });
    const reservation = await this.prisma.aiConversation.updateMany({
      where: { id: conversationId, userId, questionCount: { lt: MAX_AI_QUESTIONS } },
      data: { questionCount: { increment: 1 } }
    });
    if (reservation.count === 0) {
      throw new BadRequestException('Cuộc trò chuyện này đã đạt giới hạn 8 câu hỏi. Hãy tạo cuộc trò chuyện AI mới để tiếp tục.');
    }

    const messages = [
      ...history.reverse().map((message) => ({
        role: message.role === 'ASSISTANT' ? 'assistant' : 'user',
        content: message.body
      })),
      { role: 'user', content: question }
    ];

    let persisted = false;
    try {
      let response: Response;
      try {
        response = await fetch(webhookUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `${secret}`
          },
          body: JSON.stringify({
            action: 'assistant_chat',
            conversationId,
            question,
            messages,
            product: productContext
          }),
          signal: AbortSignal.timeout(30000)
        });
      } catch {
        throw new BadGatewayException('Không kết nối được chatbot AI. Tin nhắn chưa được lưu.');
      }
      if (!response.ok) throw new BadGatewayException(`Chatbot AI phản hồi lỗi HTTP ${response.status}.`);

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new BadGatewayException('Chatbot AI phải trả JSON có trường reply.');
      }
      if (!isRecord(payload) || typeof payload.reply !== 'string') {
        throw new BadGatewayException('Chatbot AI phải trả JSON có trường reply dạng chuỗi.');
      }
      const reply = payload.reply.trim();
      if (!reply || reply.length > 2000) {
        throw new BadGatewayException('Câu trả lời AI phải có từ 1 đến 2.000 ký tự.');
      }

      const result = await this.prisma.$transaction(async (transaction) => {
        const userMessage = await transaction.aiMessage.create({
          data: { conversationId, role: 'USER', body: question }
        });
        const assistantMessage = await transaction.aiMessage.create({
          data: { conversationId, role: 'ASSISTANT', body: reply }
        });
        await transaction.aiConversation.update({
          where: { id: conversationId },
          data: {
            title: history.length === 0 ? question.slice(0, 120) : conversation.title,
            updatedAt: new Date()
          }
        });
        return [userMessage, assistantMessage];
      });
      persisted = true;
      return result;
    } finally {
      if (!persisted) {
        const released = await this.prisma.aiConversation.updateMany({
          where: { id: conversationId, userId, questionCount: { gt: 0 } },
          data: { questionCount: { decrement: 1 } }
        });
        if (released.count !== 1) throw new Error('Không thể hoàn tác lượt hỏi AI chưa được lưu.');
      }
    }
  }

  private async findAccessibleThread(userId: string, threadId: string) {
    const thread = await this.prisma.chatThread.findFirst({
      where: {
        id: threadId,
        OR: [
          { buyerId: userId },
          { shop: { is: { memberships: { some: { userId } } } } }
        ]
      },
      select: {
        id: true,
        buyerId: true,
        shopId: true,
        contextProductId: true,
        contextSku: true,
        shop: { select: { name: true } },
        contextProduct: { select: { id: true, name: true } }
      }
    });
    if (!thread) throw new NotFoundException('Không tìm thấy cuộc trò chuyện.');
    return thread;
  }

  private async assertShopChatRole(userId: string, shopId: string) {
    const membership = await this.prisma.shopMembership.findUnique({
      where: { userId_shopId: { userId, shopId } },
      select: { role: true }
    });
    if (!membership) throw new NotFoundException('Không tìm thấy cửa hàng trong phạm vi tài khoản.');
    if (!SHOP_CHAT_ROLES.includes(membership.role)) {
      throw new ForbiddenException('Chỉ chủ shop hoặc nhân viên tư vấn được tham gia chat.');
    }
    return membership.role;
  }

  private getAssistantWebhookUrl() {
    const value = process.env.N8N_CHAT_WEBHOOK_URL;
    if (!value) return null;
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw new ServiceUnavailableException('N8N_CHAT_WEBHOOK_URL không phải URL hợp lệ.');
    }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      throw new ServiceUnavailableException('N8N_CHAT_WEBHOOK_URL phải là HTTP(S) URL và không chứa thông tin đăng nhập.');
    }
    if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') {
      throw new ServiceUnavailableException('Chatbot production phải sử dụng HTTPS.');
    }
    return url.toString();
  }

  private productUrl(productId: string) {
    const origin = process.env.WEB_ORIGIN ?? 'http://localhost:5173';
    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      throw new ServiceUnavailableException('WEB_ORIGIN không phải URL hợp lệ.');
    }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      throw new ServiceUnavailableException('WEB_ORIGIN phải là HTTP(S) URL không chứa thông tin đăng nhập.');
    }
    return new URL(`/products/${encodeURIComponent(productId)}`, url).toString();
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
