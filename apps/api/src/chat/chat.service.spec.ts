import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ChatService } from './chat.service';

describe('ChatService access', () => {
  it('stores the selected product and validates its SKU when opening a shop thread', async () => {
    const prisma = {
      shop: { findFirst: jest.fn().mockResolvedValue({ id: 'shop-1' }) },
      product: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'product-1',
          variants: [{ sku: 'SKU-1' }, { sku: 'SKU-2' }]
        })
      },
      chatThread: {
        upsert: jest.fn().mockResolvedValue({ id: 'thread-1' })
      }
    };
    const service = new ChatService(prisma as never);

    await service.openThread('buyer-1', { shopId: 'shop-1', productId: 'product-1', sku: 'SKU-2' });

    expect(prisma.chatThread.upsert).toHaveBeenCalledWith(expect.objectContaining({
      update: { contextProductId: 'product-1', contextSku: 'SKU-2' },
      create: { buyerId: 'buyer-1', shopId: 'shop-1', contextProductId: 'product-1', contextSku: 'SKU-2' }
    }));
  });

  it('rejects a SKU that does not belong to the selected product', async () => {
    const prisma = {
      shop: { findFirst: jest.fn().mockResolvedValue({ id: 'shop-1' }) },
      product: { findFirst: jest.fn().mockResolvedValue({ id: 'product-1', variants: [{ sku: 'SKU-1' }] }) },
      chatThread: { upsert: jest.fn() }
    };
    const service = new ChatService(prisma as never);

    await expect(service.openThread('buyer-1', {
      shopId: 'shop-1',
      productId: 'product-1',
      sku: 'OTHER-SKU'
    })).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.chatThread.upsert).not.toHaveBeenCalled();
  });

  it('sends the validated product ID, SKU and URL with the buyer question to n8n', async () => {
    const previousFetch = global.fetch;
    const previousUrl = process.env.N8N_CHAT_WEBHOOK_URL;
    const previousSecret = process.env.N8N_CHAT_WEBHOOK_SECRET;
    const previousWebOrigin = process.env.WEB_ORIGIN;
    const transaction = {
      chatMessage: { create: jest.fn().mockResolvedValue({}) },
      chatThread: { update: jest.fn() }
    };
    const prisma = {
      chatThread: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'thread-1',
          buyerId: 'buyer-1',
          shopId: 'shop-1',
          contextProductId: 'product-1',
          contextSku: 'SKU-1',
          shop: { name: 'Shop' },
          contextProduct: { id: 'product-1', name: 'Product' }
        })
      },
      $transaction: jest.fn((callback: (database: typeof transaction) => unknown) => callback(transaction))
    };
    const service = new ChatService(prisma as never);
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({ reply: 'Còn hàng.' })
    });

    process.env.N8N_CHAT_WEBHOOK_URL = 'http://localhost:5678/webhook/shop-assistant';
    process.env.N8N_CHAT_WEBHOOK_SECRET = 'test-secret';
    process.env.WEB_ORIGIN = 'http://localhost:5173';
    global.fetch = fetchMock;
    try {
      await service.askAssistant('buyer-1', 'thread-1', { body: 'Còn hàng không?' });
      const request = fetchMock.mock.calls[0][1] as RequestInit;
      const payload = JSON.parse(String(request.body));
      expect(payload).toEqual(expect.objectContaining({
        productId: 'product-1',
        sku: 'SKU-1',
        product: expect.objectContaining({
          id: 'product-1',
          sku: 'SKU-1',
          url: 'http://localhost:5173/products/product-1'
        })
      }));
    } finally {
      global.fetch = previousFetch;
      if (previousUrl === undefined) delete process.env.N8N_CHAT_WEBHOOK_URL;
      else process.env.N8N_CHAT_WEBHOOK_URL = previousUrl;
      if (previousSecret === undefined) delete process.env.N8N_CHAT_WEBHOOK_SECRET;
      else process.env.N8N_CHAT_WEBHOOK_SECRET = previousSecret;
      if (previousWebOrigin === undefined) delete process.env.WEB_ORIGIN;
      else process.env.WEB_ORIGIN = previousWebOrigin;
    }
  });

  it('does not reveal a thread to an unrelated account', async () => {
    const prisma = {
      chatThread: { findFirst: jest.fn().mockResolvedValue(null) }
    };
    const service = new ChatService(prisma as never);

    await expect(service.messages('outsider-1', 'thread-1')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.chatThread.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: 'thread-1',
        OR: expect.arrayContaining([{ buyerId: 'outsider-1' }])
      })
    }));
  });

  it('prevents a packer from sending a shop message', async () => {
    const prisma = {
      chatThread: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'thread-1',
          buyerId: 'buyer-1',
          shopId: 'shop-1',
          shop: { name: 'Shop' }
        })
      },
      shopMembership: { findUnique: jest.fn().mockResolvedValue({ role: 'PACKER' }) },
      $transaction: jest.fn()
    };
    const service = new ChatService(prisma as never);

    await expect(service.sendMessage('packer-1', 'thread-1', { body: 'Xin chào' }))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('deletes only the sender’s own thread message and notifies its participants', async () => {
    const transaction = {
      chatMessage: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      chatThread: { update: jest.fn().mockResolvedValue({}) }
    };
    const realtime = { publishChatMessageDeleted: jest.fn() };
    const prisma = {
      chatThread: {
        findFirst: jest.fn().mockResolvedValue({ id: 'thread-1', buyerId: 'buyer-1', shopId: 'shop-1' })
      },
      $transaction: jest.fn((callback: (database: typeof transaction) => unknown) => callback(transaction))
    };
    const service = new ChatService(prisma as never, realtime as never);

    await expect(service.deleteMessage('buyer-1', 'thread-1', 'message-1')).resolves.toEqual({ success: true });
    expect(transaction.chatMessage.deleteMany).toHaveBeenCalledWith({
      where: { id: 'message-1', threadId: 'thread-1', senderId: 'buyer-1' }
    });
    expect(realtime.publishChatMessageDeleted).toHaveBeenCalledWith('buyer-1', 'shop-1', 'thread-1', 'message-1');
  });

  it('does not delete or notify when the message belongs to another sender', async () => {
    const transaction = {
      chatMessage: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      chatThread: { update: jest.fn() }
    };
    const realtime = { publishChatMessageDeleted: jest.fn() };
    const prisma = {
      chatThread: {
        findFirst: jest.fn().mockResolvedValue({ id: 'thread-1', buyerId: 'buyer-1', shopId: 'shop-1' })
      },
      $transaction: jest.fn((callback: (database: typeof transaction) => unknown) => callback(transaction))
    };
    const service = new ChatService(prisma as never, realtime as never);

    await expect(service.deleteMessage('buyer-1', 'thread-1', 'message-2'))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(transaction.chatMessage.deleteMany).toHaveBeenCalledWith({
      where: { id: 'message-2', threadId: 'thread-1', senderId: 'buyer-1' }
    });
    expect(transaction.chatThread.update).not.toHaveBeenCalled();
    expect(realtime.publishChatMessageDeleted).not.toHaveBeenCalled();
  });

  it('keeps standalone AI conversations private to their owner', async () => {
    const prisma = {
      aiConversation: { findFirst: jest.fn().mockResolvedValue(null) },
      aiMessage: { findMany: jest.fn() }
    };
    const service = new ChatService(prisma as never);

    await expect(service.aiMessages('user-2', 'conversation-1')).rejects.toMatchObject({
      status: 404
    });
    expect(prisma.aiConversation.findFirst).toHaveBeenCalledWith({
      where: { id: 'conversation-1', userId: 'user-2' },
      select: { id: true }
    });
    expect(prisma.aiMessage.findMany).not.toHaveBeenCalled();
  });

  it('deletes an AI conversation only for its owner', async () => {
    const prisma = {
      aiConversation: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) }
    };
    const service = new ChatService(prisma as never);

    await expect(service.deleteAiConversation('user-1', 'conversation-1')).resolves.toEqual({ success: true });
    expect(prisma.aiConversation.deleteMany).toHaveBeenCalledWith({
      where: { id: 'conversation-1', userId: 'user-1' }
    });
  });

  it('rejects a ninth standalone AI question without calling the assistant', async () => {
    const previousFetch = global.fetch;
    const previousUrl = process.env.N8N_CHAT_WEBHOOK_URL;
    const previousSecret = process.env.N8N_CHAT_WEBHOOK_SECRET;
    const fetchMock = jest.fn();
    const prisma = {
      aiConversation: {
        findFirst: jest.fn().mockResolvedValue({ id: 'conversation-1', title: 'Cuộc trò chuyện' }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 })
      },
      aiMessage: { findMany: jest.fn().mockResolvedValue([]) }
    };
    const service = new ChatService(prisma as never);
    process.env.N8N_CHAT_WEBHOOK_URL = 'http://localhost:5678/webhook/shop-assistant';
    process.env.N8N_CHAT_WEBHOOK_SECRET = 'test-secret';
    global.fetch = fetchMock;
    try {
      await expect(service.sendAiMessage('user-1', 'conversation-1', { body: 'Câu hỏi thứ chín' }))
        .rejects.toMatchObject({ status: 400 });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(prisma.aiConversation.updateMany).toHaveBeenCalledWith({
        where: { id: 'conversation-1', userId: 'user-1', questionCount: { lt: 8 } },
        data: { questionCount: { increment: 1 } }
      });
    } finally {
      global.fetch = previousFetch;
      if (previousUrl === undefined) delete process.env.N8N_CHAT_WEBHOOK_URL;
      else process.env.N8N_CHAT_WEBHOOK_URL = previousUrl;
      if (previousSecret === undefined) delete process.env.N8N_CHAT_WEBHOOK_SECRET;
      else process.env.N8N_CHAT_WEBHOOK_SECRET = previousSecret;
    }
  });

  it('sends and persists a standalone AI exchange without shop-thread context', async () => {
    const previousFetch = global.fetch;
    const previousUrl = process.env.N8N_CHAT_WEBHOOK_URL;
    const previousSecret = process.env.N8N_CHAT_WEBHOOK_SECRET;
    const transaction = {
      aiMessage: { create: jest.fn().mockImplementation(({ data }) => data) },
      aiConversation: { update: jest.fn() }
    };
    const prisma = {
      aiConversation: {
        findFirst: jest.fn().mockResolvedValue({ id: 'conversation-1', title: 'Cuộc trò chuyện mới' }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 })
      },
      aiMessage: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn((callback: (database: typeof transaction) => unknown) => callback(transaction))
    };
    const service = new ChatService(prisma as never);
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({ reply: 'Xin chào!' })
    });
    process.env.N8N_CHAT_WEBHOOK_URL = 'http://localhost:5678/webhook/shop-assistant';
    process.env.N8N_CHAT_WEBHOOK_SECRET = 'test-secret';
    global.fetch = fetchMock;
    try {
      await expect(service.sendAiMessage('user-1', 'conversation-1', { body: '  Chào bạn  ' }))
        .resolves.toEqual([
          { conversationId: 'conversation-1', role: 'USER', body: 'Chào bạn' },
          { conversationId: 'conversation-1', role: 'ASSISTANT', body: 'Xin chào!' }
        ]);
      const request = fetchMock.mock.calls[0][1] as RequestInit;
      const payload = JSON.parse(String(request.body));
      expect(payload).toEqual(expect.objectContaining({
        action: 'assistant_chat',
        conversationId: 'conversation-1',
        question: 'Chào bạn',
        messages: [{ role: 'user', content: 'Chào bạn' }]
      }));
      expect(transaction.aiConversation.update).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 'conversation-1' },
        data: { title: 'Chào bạn', updatedAt: expect.any(Date) }
      }));
    } finally {
      global.fetch = previousFetch;
      if (previousUrl === undefined) delete process.env.N8N_CHAT_WEBHOOK_URL;
      else process.env.N8N_CHAT_WEBHOOK_URL = previousUrl;
      if (previousSecret === undefined) delete process.env.N8N_CHAT_WEBHOOK_SECRET;
      else process.env.N8N_CHAT_WEBHOOK_SECRET = previousSecret;
    }
  });

  it('validates product and SKU context before sending a standalone AI question', async () => {
    const previousFetch = global.fetch;
    const previousUrl = process.env.N8N_CHAT_WEBHOOK_URL;
    const previousSecret = process.env.N8N_CHAT_WEBHOOK_SECRET;
    const transaction = {
      aiMessage: { create: jest.fn().mockImplementation(({ data }) => data) },
      aiConversation: { update: jest.fn() }
    };
    const prisma = {
      aiConversation: {
        findFirst: jest.fn().mockResolvedValue({ id: 'conversation-1', title: 'Cuộc trò chuyện mới' }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 })
      },
      aiMessage: { findMany: jest.fn().mockResolvedValue([]) },
      product: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'product-1',
          name: 'Áo khoác',
          shop: { id: 'shop-1', name: 'Shop Demo' },
          variants: [{ sku: 'SIZE-M', name: 'Màu đen / M', priceVnd: 250000, stockQuantity: 4 }]
        })
      },
      $transaction: jest.fn((callback: (database: typeof transaction) => unknown) => callback(transaction))
    };
    const service = new ChatService(prisma as never);
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({ reply: 'Còn 4 sản phẩm.' })
    });
    process.env.N8N_CHAT_WEBHOOK_URL = 'http://localhost:5678/webhook/shop-assistant';
    process.env.N8N_CHAT_WEBHOOK_SECRET = 'test-secret';
    global.fetch = fetchMock;
    try {
      await service.sendAiMessage('user-1', 'conversation-1', {
        body: 'Còn size M không?',
        productId: 'product-1',
        sku: 'SIZE-M'
      });
      const request = fetchMock.mock.calls[0][1] as RequestInit;
      const payload = JSON.parse(String(request.body));
      expect(payload.product).toEqual({
        id: 'product-1',
        name: 'Áo khoác',
        sku: 'SIZE-M',
        variantName: 'Màu đen / M',
        priceVnd: 250000,
        stockQuantity: 4,
        shop: { id: 'shop-1', name: 'Shop Demo' }
      });
      expect(prisma.product.findFirst).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 'product-1', status: 'ACTIVE', shop: { is: { status: 'APPROVED' } } }
      }));
    } finally {
      global.fetch = previousFetch;
      if (previousUrl === undefined) delete process.env.N8N_CHAT_WEBHOOK_URL;
      else process.env.N8N_CHAT_WEBHOOK_URL = previousUrl;
      if (previousSecret === undefined) delete process.env.N8N_CHAT_WEBHOOK_SECRET;
      else process.env.N8N_CHAT_WEBHOOK_SECRET = previousSecret;
    }
  });
});
