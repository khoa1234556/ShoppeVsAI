import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, UserNotification, UserProfile } from './api';
import { createRealtimeSocket } from './realtime';

const formatTime = (value: string) => new Date(value).toLocaleString('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

export function NotificationsPage({ profile }: { profile?: UserProfile }) {
  const queryClient = useQueryClient();
  const [realtimeError, setRealtimeError] = useState('');
  const notifications = useQuery({
    queryKey: ['notifications'],
    queryFn: api.notifications,
    enabled: Boolean(profile)
  });
  const markRead = useMutation({
    mutationFn: api.markNotificationRead,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] })
  });

  useEffect(() => {
    if (!profile) return;
    const socket = createRealtimeSocket();
    const refresh = () => void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    const clearRealtimeError = () => setRealtimeError('');
    const reportRealtimeError = (error: Error) => setRealtimeError(error.message);
    socket.on('notification:new', refresh);
    socket.on('connect', clearRealtimeError);
    socket.on('connect_error', reportRealtimeError);
    socket.connect();
    return () => {
      socket.off('notification:new', refresh);
      socket.off('connect', clearRealtimeError);
      socket.off('connect_error', reportRealtimeError);
      socket.disconnect();
    };
  }, [profile?.id, queryClient]);

  const openNotification = (notification: UserNotification) => {
    if (!notification.readAt) markRead.mutate(notification.id);
  };

  return (
    <section className="page-section">
      <div className="eyebrow">CẬP NHẬT TÀI KHOẢN</div>
      <h1 className="page-title">Thông báo</h1>
      {notifications.data && (
        <p className="notification-count">{notifications.data.unreadCount} thông báo chưa đọc</p>
      )}
      {realtimeError && (
        <div className="notice error">
          Kết nối realtime gặp lỗi: {realtimeError}. Hãy tải lại trang để kiểm tra thông báo mới nhất.
        </div>
      )}
      {notifications.isPending && <div className="state-card">Đang tải thông báo...</div>}
      {notifications.isError && <div className="notice error">{notifications.error.message}</div>}
      {markRead.isError && <div className="notice error">{markRead.error.message}</div>}
      {notifications.data?.items.length === 0 && (
        <div className="state-card">Bạn chưa có thông báo nào.</div>
      )}
      <div className="notification-list">
        {notifications.data?.items.map((notification) => (
          <article
            className={`notification-item${notification.readAt ? '' : ' unread'}`}
            key={notification.id}
          >
            <div className="notification-copy">
              <div className="notification-heading">
                <strong>{notification.title}</strong>
                {!notification.readAt && <span>Chưa đọc</span>}
              </div>
              <p>{notification.body}</p>
              <time>{formatTime(notification.createdAt)}</time>
            </div>
            <div className="notification-actions">
              {notification.order && (
                <Link
                  className="button button-quiet"
                  to={`/orders/${encodeURIComponent(notification.order.id)}`}
                  onClick={() => openNotification(notification)}
                >
                  Xem đơn hàng
                </Link>
              )}
              {!notification.readAt && (
                <button
                  className="button button-primary"
                  type="button"
                  disabled={markRead.isPending}
                  onClick={() => markRead.mutate(notification.id)}
                >
                  Đánh dấu đã đọc
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
