import { FormEvent, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { api, ChatMessage, ChatThread, UserProfile } from './api';
import { createRealtimeSocket } from './realtime';

const formatTime = (value: string) => new Date(value).toLocaleString('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  day: '2-digit',
  month: '2-digit'
});

export function MessagesPage({ profile }: { profile?: UserProfile }) {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedShopId = searchParams.get('shopId') ?? '';
  const requestedProductId = searchParams.get('productId') ?? undefined;
  const requestedSku = searchParams.get('sku') ?? undefined;
  const [selectedThreadId, setSelectedThreadId] = useState(searchParams.get('threadId') ?? '');
  const [draft, setDraft] = useState('');
  const messageListRef = useRef<HTMLDivElement>(null);
  const realtimeRef = useRef<ReturnType<typeof createRealtimeSocket> | null>(null);
  const buyerThreads = useQuery({
    queryKey: ['chat-threads'],
    queryFn: api.chatThreads,
    enabled: Boolean(profile)
  });
  const canViewShopInbox = profile?.activeWorkspace.role === 'OWNER'
    || profile?.activeWorkspace.role === 'CONSULTANT';
  const shopThreads = useQuery({
    queryKey: ['shop-chat-threads', profile?.activeWorkspace.id],
    queryFn: () => api.shopChatThreads(profile?.activeWorkspace.id ?? ''),
    enabled: Boolean(profile && canViewShopInbox)
  });
  const openedThread = useQuery({
    queryKey: ['chat-open-thread', requestedShopId, requestedProductId, requestedSku],
    queryFn: () => api.openChatThread(requestedShopId, requestedProductId, requestedSku),
    enabled: Boolean(requestedShopId && profile),
    retry: false
  });
  useEffect(() => {
    if (openedThread.data && searchParams.get('threadId') !== openedThread.data.id) {
      setSelectedThreadId(openedThread.data.id);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set('threadId', openedThread.data.id);
      setSearchParams(nextParams, { replace: true });
      void queryClient.invalidateQueries({ queryKey: ['chat-threads'] });
      void queryClient.invalidateQueries({ queryKey: ['shop-chat-threads'] });
    }
  }, [openedThread.data, queryClient, searchParams, setSearchParams]);

  useEffect(() => {
    if (!profile) return;
    const socket = createRealtimeSocket();
    realtimeRef.current = socket;
    const joinShopInbox = () => {
      if (profile.activeWorkspace.role === 'OWNER' || profile.activeWorkspace.role === 'CONSULTANT') {
        socket.emit('chat:join-shop', profile.activeWorkspace.id);
      }
    };
    const refreshChat = () => {
      void queryClient.invalidateQueries({ queryKey: ['chat-messages'] });
      void queryClient.invalidateQueries({ queryKey: ['chat-threads'] });
      void queryClient.invalidateQueries({ queryKey: ['shop-chat-threads'] });
    };
    socket.on('connect', joinShopInbox);
    socket.on('chat:message', refreshChat);
    socket.on('chat:message-deleted', refreshChat);
    socket.connect();
    return () => {
      socket.off('connect', joinShopInbox);
      socket.off('chat:message', refreshChat);
      socket.off('chat:message-deleted', refreshChat);
      socket.disconnect();
      realtimeRef.current = null;
    };
  }, [profile?.id, profile?.activeWorkspace.id, profile?.activeWorkspace.role, queryClient]);

  useEffect(() => {
    const socket = realtimeRef.current;
    if (!socket || !selectedThreadId) return;
    const joinThread = () => socket.emit('chat:join-thread', selectedThreadId);
    if (socket.connected) joinThread();
    else socket.once('connect', joinThread);
    return () => {
      socket.off('connect', joinThread);
    };
  }, [selectedThreadId, profile?.id]);

  const allThreads = [...(buyerThreads.data ?? []), ...(shopThreads.data ?? [])];
  const selectedThread = openedThread.data?.id === selectedThreadId
    ? openedThread.data
    : allThreads.find((thread) => thread.id === selectedThreadId);
  const messages = useQuery({
    queryKey: ['chat-messages', selectedThreadId],
    queryFn: () => api.chatMessages(selectedThreadId),
    enabled: Boolean(selectedThreadId),
    refetchInterval: 4000
  });
  const assistantStatus = useQuery({
    queryKey: ['chat-assistant-status'],
    queryFn: api.chatAssistantStatus,
    enabled: selectedThread?.buyerId === profile?.id
  });
  const refreshConversation = (threadId = selectedThreadId) => {
    void queryClient.invalidateQueries({ queryKey: ['chat-messages', threadId] });
    void queryClient.invalidateQueries({ queryKey: ['chat-threads'] });
    void queryClient.invalidateQueries({ queryKey: ['shop-chat-threads'] });
  };
  const send = useMutation({
    mutationFn: () => api.sendChatMessage(selectedThreadId, draft.trim()),
    onSuccess: () => {
      setDraft('');
      refreshConversation();
    }
  });
  const askAssistant = useMutation({
    mutationFn: () => api.askChatAssistant(selectedThreadId, draft.trim()),
    onSuccess: () => {
      setDraft('');
      refreshConversation();
    }
  });
  const deleteMessage = useMutation({
    mutationFn: ({ threadId, messageId }: { threadId: string; messageId: string }) =>
      api.deleteChatMessage(threadId, messageId),
    onSuccess: (_result, { threadId }) => refreshConversation(threadId)
  });

  useEffect(() => {
    if (messageListRef.current) {
      messageListRef.current.scrollTop = messageListRef.current.scrollHeight;
    }
  }, [messages.data]);

  const selectThread = (threadId: string) => {
    setSelectedThreadId(threadId);
    setSearchParams({ threadId });
  };
  const submitMessage = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (draft.trim() && selectedThreadId) send.mutate();
  };
  const submitAssistantQuestion = () => {
    if (draft.trim() && selectedThreadId) askAssistant.mutate();
  };
  const confirmDeleteMessage = (messageId: string) => {
    if (!selectedThreadId || !window.confirm('Xóa vĩnh viễn tin nhắn này khỏi cuộc trò chuyện?')) return;
    deleteMessage.mutate({ threadId: selectedThreadId, messageId });
  };

  return (
    <section className="page-section seller-chat-page">
      <div className="eyebrow">HỖ TRỢ MUA HÀNG</div>
      <h1 className="page-title">Tin nhắn</h1>
      <div className="chat-layout">
        <aside className="chat-inbox">
          <h2>Cuộc trò chuyện</h2>
          {requestedShopId && openedThread.isPending && <div className="state-card">Đang mở cuộc trò chuyện...</div>}
          {openedThread.isError && <div className="notice error">{openedThread.error.message}</div>}
          {buyerThreads.isError && <div className="notice error">{buyerThreads.error.message}</div>}
          {(buyerThreads.data ?? []).map((thread) => (
            <ThreadButton
              key={`buyer-${thread.id}`}
              thread={thread}
              active={thread.id === selectedThreadId}
              label={thread.shop.name}
              onClick={selectThread}
            />
          ))}
          {canViewShopInbox && (
            <>
              <h3>Hộp thư cửa hàng</h3>
              {shopThreads.isError && <div className="notice error">{shopThreads.error.message}</div>}
              {(shopThreads.data ?? []).map((thread) => (
                <ThreadButton
                  key={`shop-${thread.id}`}
                  thread={thread}
                  active={thread.id === selectedThreadId}
                  label={thread.buyer?.fullName ?? 'Người mua'}
                  onClick={selectThread}
                />
              ))}
            </>
          )}
          {buyerThreads.isSuccess && buyerThreads.data.length === 0 && !requestedShopId && (
            <p className="chat-empty">Bạn chưa có cuộc trò chuyện. Mở một sản phẩm và chọn “Trò chuyện với người bán”.</p>
          )}
        </aside>
        <section className="chat-panel">
          {selectedThread ? (
            <>
              <header className="chat-header">
                <div>
                  <strong>{selectedThread.shop.name}</strong>
                  <span>{selectedThread.buyerId === profile?.id ? 'Người bán' : `Người mua: ${selectedThread.buyer?.fullName ?? 'Khách hàng'}`}</span>
                  {selectedThread.contextProduct && (
                    <a
                      className="chat-product-link"
                      href={`/products/${encodeURIComponent(selectedThread.contextProduct.id)}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Sản phẩm: {selectedThread.contextProduct.name}
                      {selectedThread.contextSku ? ` · SKU ${selectedThread.contextSku}` : ''} · Mở liên kết
                    </a>
                  )}
                </div>
              </header>
              <div className="chat-messages" ref={messageListRef} aria-live="polite">
                {messages.isPending && <div className="state-card">Đang tải tin nhắn...</div>}
                {messages.isError && <div className="notice error">{messages.error.message}</div>}
                {messages.data?.map((message) => (
                  <ChatBubble
                    key={message.id}
                    message={message}
                    currentUserId={profile?.id}
                    onDelete={confirmDeleteMessage}
                    deleteDisabled={deleteMessage.isPending}
                  />
                ))}
                {messages.isSuccess && messages.data.length === 0 && (
                  <p className="chat-empty">Gửi lời chào để bắt đầu trao đổi với cửa hàng.</p>
                )}
              </div>
              <form className="chat-composer" onSubmit={submitMessage}>
                <textarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  className="chat-composer-input"
                  maxLength={2000}
                  rows={3}
                  placeholder="Nhập tin nhắn cho người bán..."
                  aria-label="Nội dung tin nhắn"
                />
                <div className="chat-composer-actions">
                  {selectedThread.buyerId === profile?.id && assistantStatus.data?.enabled && (
                    <button
                      type="button"
                      className="button button-quiet"
                      disabled={!draft.trim() || askAssistant.isPending || send.isPending}
                      onClick={submitAssistantQuestion}
                    >
                      {askAssistant.isPending ? 'Đang hỏi trợ lý...' : 'Hỏi trợ lý AI'}
                    </button>
                  )}
                  <button className="button button-primary" disabled={!draft.trim() || send.isPending || askAssistant.isPending}>
                    {send.isPending ? 'Đang gửi...' : 'Gửi cho người bán'}
                  </button>
                </div>
                {selectedThread.buyerId === profile?.id && assistantStatus.data?.enabled && (
                  <small className="chat-privacy-note">Câu hỏi bạn gửi cho trợ lý sẽ được chuyển tới n8n; không gửi thông tin tài khoản, địa chỉ hay lịch sử chat.</small>
                )}
                {assistantStatus.isError && <div className="notice error">{assistantStatus.error.message}</div>}
                {send.error && <div className="notice error">{send.error.message}</div>}
                {askAssistant.error && <div className="notice error">{askAssistant.error.message}</div>}
                {deleteMessage.error && <div className="notice error">{deleteMessage.error.message}</div>}
              </form>
            </>
          ) : (
            <div className="chat-placeholder">
              <span>✦</span>
              <h2>Trao đổi trực tiếp với cửa hàng</h2>
              <p>Chọn một cuộc trò chuyện hoặc mở sản phẩm để nhắn tin cho người bán.</p>
            </div>
          )}
        </section>
      </div>
    </section>
  );
}

function ThreadButton({
  thread,
  active,
  label,
  onClick
}: {
  thread: ChatThread;
  active: boolean;
  label: string;
  onClick: (threadId: string) => void;
}) {
  const lastMessage = thread.messages[0];
  return (
    <button
      type="button"
      className={`chat-thread-button${active ? ' active' : ''}`}
      onClick={() => onClick(thread.id)}
    >
      <span className="chat-thread-top"><strong>{label}</strong><time>{formatTime(thread.updatedAt)}</time></span>
      <span className="chat-thread-preview">
        {lastMessage ? `${lastMessage.senderRole === 'BOT' ? 'Trợ lý' : `${lastMessage.sender?.fullName ?? 'Người gửi'}:`} ${lastMessage.body}` : 'Chưa có tin nhắn'}
      </span>
    </button>
  );
}

function ChatBubble({
  message,
  currentUserId,
  onDelete,
  deleteDisabled
}: {
  message: ChatMessage;
  currentUserId?: string;
  onDelete: (messageId: string) => void;
  deleteDisabled: boolean;
}) {
  const mine = message.senderId === currentUserId;
  const roleLabel = message.senderRole === 'BOT'
    ? 'Trợ lý AI'
    : message.sender?.fullName ?? (message.senderRole === 'SHOP' ? 'Cửa hàng' : 'Người mua');
  return (
    <article className={`chat-message${mine ? ' mine' : ''}${message.senderRole === 'BOT' ? ' assistant' : ''}`}>
      <div className="chat-message-meta"><strong>{roleLabel}</strong><time>{formatTime(message.createdAt)}</time></div>
      <p className="chat-message-body">{message.body}</p>
      <button
        type="button"
        className="chat-message-delete"
        onClick={() => onDelete(message.id)}
        disabled={deleteDisabled}
        aria-label="Xóa vĩnh viễn tin nhắn"
      >
        Xóa
      </button>
    </article>
  );
}
