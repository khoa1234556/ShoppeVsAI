import { FormEvent, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { AiConversation, AiMessage, api } from './api';

const AI_QUESTION_LIMIT = 8;

const formatTime = (value: string) => new Date(value).toLocaleString('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  day: '2-digit',
  month: '2-digit'
});

export function AiChatPage() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const productId = searchParams.get('productId') ?? undefined;
  const sku = searchParams.get('sku') ?? undefined;
  const [selectedConversationId, setSelectedConversationId] = useState('');
  const [draft, setDraft] = useState('');
  const messageListRef = useRef<HTMLDivElement>(null);
  const conversations = useQuery({
    queryKey: ['ai-conversations'],
    queryFn: api.aiConversations
  });
  const assistantStatus = useQuery({
    queryKey: ['chat-assistant-status'],
    queryFn: api.chatAssistantStatus
  });
  const selectedConversation = conversations.data?.find((item) => item.id === selectedConversationId);
  const questionCount = selectedConversation?.questionCount ?? 0;
  const questionLimitReached = questionCount >= AI_QUESTION_LIMIT;
  const messages = useQuery({
    queryKey: ['ai-messages', selectedConversationId],
    queryFn: () => api.aiMessages(selectedConversationId),
    enabled: Boolean(selectedConversationId)
  });
  const createConversation = useMutation({
    mutationFn: api.createAiConversation,
    onSuccess: (conversation) => {
      setSelectedConversationId(conversation.id);
      void queryClient.invalidateQueries({ queryKey: ['ai-conversations'] });
    }
  });
  const send = useMutation({
    mutationFn: async (body: string) => {
      const conversation = selectedConversationId
        ? { id: selectedConversationId }
        : await api.createAiConversation();
      if (!selectedConversationId) setSelectedConversationId(conversation.id);
      return {
        conversationId: conversation.id,
        messages: await api.sendAiMessage(conversation.id, body, { productId, sku })
      };
    },
    onSuccess: ({ conversationId }) => {
      setDraft('');
      void queryClient.invalidateQueries({ queryKey: ['ai-messages', conversationId] });
      void queryClient.invalidateQueries({ queryKey: ['ai-conversations'] });
    }
  });
  const deleteConversation = useMutation({
    mutationFn: api.deleteAiConversation,
    onSuccess: (_result, conversationId) => {
      const remaining = queryClient.setQueryData<AiConversation[]>(
        ['ai-conversations'],
        (current) => current?.filter((conversation) => conversation.id !== conversationId)
      );
      queryClient.removeQueries({ queryKey: ['ai-messages', conversationId], exact: true });
      if (selectedConversationId === conversationId) {
        setSelectedConversationId(remaining?.[0]?.id ?? '');
      }
      void queryClient.invalidateQueries({ queryKey: ['ai-conversations'] });
    }
  });

  useEffect(() => {
    if (!selectedConversationId && conversations.data?.[0]) {
      setSelectedConversationId(conversations.data[0].id);
    }
  }, [conversations.data, selectedConversationId]);

  useEffect(() => {
    messageListRef.current?.scrollTo({ top: messageListRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages.data]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = draft.trim();
    if (body && assistantStatus.data?.enabled && !send.isPending && !questionLimitReached) send.mutate(body);
  };

  const confirmDeleteConversation = (conversationId: string) => {
    if (!window.confirm('Xóa vĩnh viễn cuộc trò chuyện này và toàn bộ lịch sử tin nhắn?')) return;
    deleteConversation.mutate(conversationId);
  };

  return (
    <section className="page-section ai-chat-page">
      
      {assistantStatus.data && !assistantStatus.data.enabled && (
        <div className="notice warning">Chat AI chưa được cấu hình. Hãy thiết lập N8N_CHAT_WEBHOOK_URL và N8N_CHAT_WEBHOOK_SECRET trong apps/api/.env.</div>
      )}
      {assistantStatus.isError && <div className="notice error">{assistantStatus.error.message}</div>}
      <div className="chat-layout ai-chat-layout">
        <aside className="chat-inbox ai-chat-inbox">
          <div className="ai-conversation-heading">
            <h2>Lịch sử</h2>
            <button
              className="button button-primary"
              onClick={() => createConversation.mutate()}
              disabled={createConversation.isPending}
            >
              + Chat mới
            </button>
          </div>
          {createConversation.error && <div className="notice error">{createConversation.error.message}</div>}
          {deleteConversation.error && <div className="notice error">{deleteConversation.error.message}</div>}
          {conversations.isError && <div className="notice error">{conversations.error.message}</div>}
          {conversations.data?.map((conversation) => (
            <div className="ai-conversation-row" key={conversation.id}>
              <button
                type="button"
                className={`chat-thread-button${conversation.id === selectedConversationId ? ' active' : ''}`}
                onClick={() => setSelectedConversationId(conversation.id)}
              >
                <span className="chat-thread-top">
                  <strong>{conversation.title}</strong>
                  <time>{formatTime(conversation.updatedAt)}</time>
                </span>
                <span className="chat-thread-preview">
                  {conversation.messages[0]?.body ?? 'Chưa có tin nhắn'}
                </span>
              </button>
              <button
                type="button"
                className="ai-conversation-delete"
                onClick={() => confirmDeleteConversation(conversation.id)}
                disabled={deleteConversation.isPending}
                aria-label={`Xóa vĩnh viễn cuộc trò chuyện ${conversation.title}`}
              >
                Xóa
              </button>
            </div>
          ))}
          {conversations.isSuccess && conversations.data.length === 0 && (
            <p className="chat-empty">Bắt đầu bằng cách tạo cuộc trò chuyện mới.</p>
          )}
        </aside>
        <section className="chat-panel">
          <header className="chat-header">
            <div className="ai-chat-header-content">
              <strong>{selectedConversation?.title ?? 'Trợ lý AI'}</strong>
              {productId && <span>Link sản phẩm{sku ? ` · SKU ${sku}` : ''}.</span>}
              <span className="ai-chat-question-count">
                {questionCount}/{AI_QUESTION_LIMIT} câu hỏi
              </span>
            </div>
          </header>
          <div className="chat-messages" ref={messageListRef} aria-live="polite">
            {messages.isPending && selectedConversationId && <div className="state-card">Đang tải tin nhắn...</div>}
            {messages.isError && <div className="notice error">{messages.error.message}</div>}
            {messages.data?.map((message) => (
              <AiChatBubble
                key={message.id}
                message={message}
              />
            ))}
            {messages.isSuccess && messages.data.length === 0 && (
              <p className="chat-empty">Hãy gửi câu hỏi đầu tiên để bắt đầu.</p>
            )}
            {!selectedConversationId && (
              <div className="chat-placeholder">
                <span>✦</span>
                <h2>Trợ lý AI riêng</h2>
                <p>Đặt câu hỏi, trao đổi ý tưởng hoặc bắt đầu một chủ đề mới.</p>
              </div>
            )}
            <div />
          </div>
          <form className="chat-composer" onSubmit={submit}>
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              className="chat-composer-input ai-chat-composer-input"
              maxLength={2000}
              rows={3}
              placeholder={questionLimitReached ? 'Đã đạt giới hạn. Hãy tạo chat AI mới.' : 'Nhập câu hỏi cho AI...'}
              aria-label="Nội dung tin nhắn gửi AI"
              disabled={questionLimitReached}
            />
            <div className="chat-composer-actions">
              <button
                className="button button-primary"
                disabled={!draft.trim() || !assistantStatus.data?.enabled || send.isPending || questionLimitReached}
              >
                {send.isPending ? 'AI đang trả lời...' : 'Gửi câu hỏi'}
              </button>
            </div>
            {questionLimitReached && (
              <p className="ai-chat-limit-note">
                Đoạn chat này đã đủ 8 câu hỏi. Tạo đoạn chat AI mới để tiếp tục.
              </p>
            )}
            {send.error && <div className="notice error">{send.error.message}</div>}
          </form>
        </section>
      </div>
    </section>
  );
}

function AiChatBubble({ message }: { message: AiMessage }) {
  const mine = message.role === 'USER';
  return (
    <article className={`chat-message${mine ? ' mine' : ' assistant'}`}>
      <div className="chat-message-meta">
        <strong>{mine ? 'Bạn' : 'Trợ lý AI'}</strong>
        <time>{formatTime(message.createdAt)}</time>
      </div>
      <p className="chat-message-body ai-chat-message-body">{message.body}</p>
    </article>
  );
}
