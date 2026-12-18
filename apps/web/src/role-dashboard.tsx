import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, UserProfile } from './api';
import { AddressBookPage } from './shopping';
import { removeCart } from './cart-storage';

const formatVnd = (amount: number) => `${new Intl.NumberFormat('vi-VN').format(amount)}₫`;

function StatCards({ items }: { items: { label: string; value: string; detail?: string }[] }) {
  return (
    <div className="dashboard-stats">
      {items.map((item) => (
        <article className="dashboard-stat" key={item.label}>
          <span>{item.label}</span>
          <strong>{item.value}</strong>
          {item.detail && <small>{item.detail}</small>}
        </article>
      ))}
    </div>
  );
}

export function RoleDashboardPage({ profile }: { profile?: UserProfile }) {
  if (!profile) return <div className="state-card page-state">Đang tải thông tin tài khoản...</div>;
  if (profile.isPlatformAdmin) return <AdminDashboard />;
  if (profile.activeWorkspace.role === 'OWNER') return <ShopDashboard profile={profile} />;
  if (profile.isCourier) return <CourierDashboard />;
  if (profile.affiliateStatus === 'APPROVED') return <AffiliateDashboard />;
  return <div className="notice error page-state">Tài khoản chưa có quyền truy cập trang tổng quan.</div>;
}

function AdminDashboard() {
  const dashboard = useQuery({ queryKey: ['admin-dashboard'], queryFn: api.adminDashboard });
  if (dashboard.isPending) return <div className="state-card page-state">Đang tải thống kê sàn...</div>;
  if (dashboard.isError) return <div className="notice error page-state">{dashboard.error.message}</div>;
  const { metrics, finance } = dashboard.data;
  return (
    <section className="page-section dashboard-page">
      <div className="eyebrow">TRUNG TÂM ĐIỀU HÀNH</div>
      <h1 className="page-title">Tổng quan sàn</h1>
      <p className="dashboard-intro">Thống kê người dùng, hoạt động thương mại và kết quả tài chính toàn nền tảng.</p>
      <StatCards items={[
        { label: 'Doanh số', value: formatVnd(metrics.salesVnd), detail: `${metrics.orderCount} đơn hàng` },
        { label: 'Kết quả sàn', value: formatVnd(finance.netPlatformResultVnd), detail: 'Từ sổ cái đã ghi nhận' },
        { label: 'Người dùng', value: metrics.userCount.toLocaleString('vi-VN'), detail: `${metrics.courierCount} nhân viên giao hàng` },
        { label: 'Cửa hàng', value: metrics.shopCount.toLocaleString('vi-VN'), detail: `${metrics.approvedShopCount} đã duyệt · ${metrics.pendingShopCount} chờ duyệt` },
        { label: 'Sản phẩm đang bán', value: metrics.activeProductCount.toLocaleString('vi-VN') },
        { label: 'Đơn chờ xác nhận', value: metrics.pendingOrderCount.toLocaleString('vi-VN') },
        { label: 'Vận đơn đang giao', value: metrics.inTransitShipmentCount.toLocaleString('vi-VN') },
        { label: 'Hồ sơ KOL chờ duyệt', value: metrics.pendingAffiliateCount.toLocaleString('vi-VN') },
        { label: 'Sự kiện đang chạy', value: metrics.activeEventCount.toLocaleString('vi-VN') }
      ]} />
      <section className="dashboard-panel">
        <div className="dashboard-panel-heading">
          <div><div className="eyebrow">HOẠT ĐỘNG MỚI</div><h2>Đơn hàng cửa hàng gần đây</h2></div>
          <Link className="inline-link" to="/admin/business">Quản trị sàn</Link>
        </div>
        {dashboard.data.recentOrders.length === 0
          ? <p className="dashboard-empty">Chưa có đơn hàng.</p>
          : dashboard.data.recentOrders.map((order) => (
            <div className="dashboard-row" key={order.id}>
              <span><strong>{order.shop.name}</strong><small>{new Date(order.createdAt).toLocaleString('vi-VN')}</small></span>
              <span className="status-pill">{order.status}</span>
              <strong>{formatVnd(order.subtotalVnd)}</strong>
            </div>
          ))}
      </section>
    </section>
  );
}

function ShopDashboard({ profile }: { profile: UserProfile }) {
  const shopId = profile.activeWorkspace.id;
  const dashboard = useQuery({
    queryKey: ['shop-dashboard', shopId],
    queryFn: () => api.shopDashboard(shopId)
  });
  if (dashboard.isPending) return <div className="state-card page-state">Đang tải thống kê cửa hàng...</div>;
  if (dashboard.isError) return <div className="notice error page-state">{dashboard.error.message}</div>;
  const stats = dashboard.data;
  return (
    <section className="page-section dashboard-page">
      <div className="eyebrow">ĐỐI TÁC BÁN HÀNG</div>
      <h1 className="page-title">Tổng quan cửa hàng</h1>
      <p className="dashboard-intro">Doanh số và số tiền dự kiến nhận được từ sổ cái cửa hàng.</p>
      <StatCards items={[
        { label: 'Doanh số', value: formatVnd(stats.salesVnd), detail: `${stats.orderCount} đơn hàng` },
        { label: 'Tạm tính lợi nhuận', value: formatVnd(stats.profitEstimateVnd), detail: 'Chưa trừ giá vốn hàng hóa' },
        { label: 'Phí sàn', value: formatVnd(stats.platformFeeVnd) },
        { label: 'Chi phí voucher', value: formatVnd(stats.voucherCostVnd) },
        { label: 'Đơn chờ xác nhận', value: stats.pendingOrderCount.toLocaleString('vi-VN') },
        { label: 'Đơn đang xử lý', value: stats.inProgressOrderCount.toLocaleString('vi-VN') },
        { label: 'Đơn đã giao', value: stats.deliveredOrderCount.toLocaleString('vi-VN') },
        { label: 'Dự kiến nhận', value: formatVnd(stats.payableVnd) }
      ]} />
      <div className="dashboard-shortcuts">
        <Link className="button button-primary" to={`/shops/${shopId}/orders`}>Quản lý đơn hàng</Link>
        <Link className="button button-quiet" to={`/shops/${shopId}/products`}>Quản lý sản phẩm</Link>
        <Link className="button button-quiet" to={`/shops/${shopId}/business`}>Tài chính và voucher</Link>
      </div>
    </section>
  );
}

function AffiliateDashboard() {
  const dashboard = useQuery({ queryKey: ['affiliate-dashboard'], queryFn: api.affiliateDashboard });
  if (dashboard.isPending) return <div className="state-card page-state">Đang tải thống kê KOL...</div>;
  if (dashboard.isError) return <div className="notice error page-state">{dashboard.error.message}</div>;
  const stats = dashboard.data;
  return (
    <section className="page-section dashboard-page">
      <div className="eyebrow">KÊNH TIẾP THỊ LIÊN KẾT</div>
      <h1 className="page-title">Tổng quan KOL</h1>
      <p className="dashboard-intro">Theo dõi doanh số sản phẩm được giới thiệu và thu nhập hoa hồng.</p>
      <StatCards items={[
        { label: 'Doanh số giới thiệu', value: formatVnd(stats.salesVnd), detail: `${stats.orderCount} đơn hàng` },
        { label: 'Thu nhập hoa hồng', value: formatVnd(stats.incomeVnd) },
        { label: 'Lợi nhuận từ hoa hồng', value: formatVnd(stats.profitVnd) },
        { label: 'Lượt nhấp liên kết', value: stats.clickCount.toLocaleString('vi-VN') },
        { label: 'Đang chờ đối soát', value: formatVnd(stats.pendingVnd) },
        { label: 'Có thể nhận', value: formatVnd(stats.availableVnd) },
        { label: 'Đã thanh toán', value: formatVnd(stats.paidVnd) }
      ]} />
      <div className="dashboard-shortcuts">
        <Link className="button button-primary" to="/affiliate">Quản lý link và hoa hồng</Link>
      </div>
    </section>
  );
}

function CourierDashboard() {
  const queryClient = useQueryClient();
  const dashboard = useQuery({ queryKey: ['courier-dashboard'], queryFn: api.courierDashboard });
  const delivered = useMutation({
    mutationFn: api.markCourierShipmentDelivered,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['courier-dashboard'] })
  });
  if (dashboard.isPending) return <div className="state-card page-state">Đang tải danh sách vận đơn...</div>;
  if (dashboard.isError) return <div className="notice error page-state">{dashboard.error.message}</div>;
  const stats = dashboard.data;
  return (
    <section className="page-section dashboard-page">
      <div className="eyebrow">NHÂN VIÊN GIAO HÀNG</div>
      <h1 className="page-title">Vận đơn của tôi</h1>
      <StatCards items={[
        { label: 'Được phân công', value: stats.assignedCount.toLocaleString('vi-VN') },
        { label: 'Đang vận chuyển', value: stats.inTransitCount.toLocaleString('vi-VN') },
        { label: 'Đã giao', value: stats.deliveredCount.toLocaleString('vi-VN') }
      ]} />
      {delivered.error && <div className="notice error">{delivered.error.message}</div>}
      <section className="dashboard-panel">
        <div className="dashboard-panel-heading">
          <div><div className="eyebrow">DANH SÁCH ĐƯỢC GIAO</div><h2>Vận đơn gần đây</h2></div>
        </div>
        {stats.shipments.length === 0
          ? <p className="dashboard-empty">Chưa có vận đơn được phân công.</p>
          : stats.shipments.map((shipment) => (
            <article className="courier-shipment" key={shipment.id}>
              <div className="dashboard-row courier-shipment-heading">
                <span><strong>{shipment.shopOrder.shop.name}</strong><small>{shipment.carrier} · {shipment.trackingNumber}</small></span>
                <span className="status-pill">{shipment.status}</span>
              </div>
              <p>{shipment.shopOrder.order.recipientName} · {shipment.shopOrder.order.recipientPhone}</p>
              <p>{shipment.shopOrder.order.addressLine}, {shipment.shopOrder.order.province}</p>
              <small>{shipment.shopOrder.items.map((item) => `${item.productName} × ${item.quantity}`).join(' · ')}</small>
              {shipment.status === 'IN_TRANSIT' && (
                <button
                  className="button button-primary"
                  disabled={delivered.isPending}
                  onClick={() => delivered.mutate(shipment.id)}
                >
                  {delivered.isPending ? 'Đang cập nhật...' : 'Xác nhận đã giao'}
                </button>
              )}
            </article>
          ))}
      </section>
    </section>
  );
}

export function AccountSettingsPage({
  profile,
  onSwitchAccount
}: {
  profile?: UserProfile;
  onSwitchAccount: () => void;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const avatar = useMutation({
    mutationFn: api.updateAvatar,
    onSuccess: (updatedProfile) => queryClient.setQueryData(['me'], updatedProfile)
  });
  const [passwordError, setPasswordError] = useState('');
  const [passwordChanged, setPasswordChanged] = useState(false);
  const password = useMutation({
    mutationFn: api.changePassword,
    onSuccess: () => setPasswordChanged(true)
  });
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const deleteAccount = useMutation({
    mutationFn: api.deleteAccount,
    onSuccess: async () => {
      if (profile?.id) removeCart(window.localStorage, profile.id);
      queryClient.clear();
      await navigate('/login?accountDeleted=1', { replace: true });
    }
  });

  const submitPassword = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const currentPassword = String(data.get('currentPassword') ?? '');
    const newPassword = String(data.get('newPassword') ?? '');
    const confirmPassword = String(data.get('confirmPassword') ?? '');
    if (newPassword !== confirmPassword) {
      setPasswordError('Mật khẩu mới nhập lại chưa trùng khớp.');
      setPasswordChanged(false);
      return;
    }
    setPasswordError('');
    setPasswordChanged(false);
    password.mutate({ currentPassword: currentPassword || undefined, newPassword });
  };

  return (
    <section className="page-section settings-page">
      <div className="eyebrow">TÀI KHOẢN</div>
      <h1 className="page-title">Cài đặt</h1>
      <section className="settings-card">
        <h2>Ảnh đại diện</h2>
        <div className="settings-avatar-row">
          {profile?.avatarUrl
            ? <img className="settings-avatar" src={api.mediaUrl(profile.avatarUrl)} alt="Ảnh đại diện" />
            : <span className="settings-avatar settings-avatar-fallback">{profile?.fullName.charAt(0) ?? '?'}</span>}
          <div>
            <p>{profile?.fullName}</p>
            <label className="button button-quiet avatar-upload">
              Chọn ảnh
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) avatar.mutate(file);
                }}
              />
            </label>
          </div>
        </div>
        <small>JPEG, PNG, WebP hoặc GIF; tối đa 5 MB.</small>
        {avatar.error && <div className="notice error">{avatar.error.message}</div>}
      </section>
      <section className="settings-card">
        <h2>Đổi mật khẩu</h2>
        <form className="settings-form" onSubmit={submitPassword}>
          <label>Mật khẩu hiện tại (để trống nếu tài khoản chỉ đăng nhập bằng Google/Facebook)
            <input name="currentPassword" type="password" autoComplete="current-password" />
          </label>
          <label>Mật khẩu mới
            <input name="newPassword" type="password" minLength={8} maxLength={72} required autoComplete="new-password" />
          </label>
          <label>Nhập lại mật khẩu mới
            <input name="confirmPassword" type="password" minLength={8} maxLength={72} required autoComplete="new-password" />
          </label>
          {(passwordError || password.error) && <div className="notice error">{passwordError || password.error?.message}</div>}
          {passwordChanged && <div className="notice success">Đã cập nhật mật khẩu.</div>}
          <button
            className="button button-primary"
            disabled={password.isPending}
          >
            {password.isPending ? 'Đang cập nhật...' : 'Lưu mật khẩu'}
          </button>
        </form>
      </section>
      <section className="settings-card">
        <h2>Chuyển tài khoản</h2>
        <p>Đăng xuất tài khoản hiện tại để đăng nhập bằng tài khoản khác.</p>
        <button className="button button-quiet" onClick={onSwitchAccount}>Đăng xuất và chuyển tài khoản</button>
      </section>
      <section className="settings-card">
        <AddressBookPage embedded />
      </section>
      <section className="settings-card settings-danger">
        <h2>Xóa tài khoản</h2>
        <p>
          Tài khoản sẽ bị vô hiệu hóa và thông tin nhận hàng trong lịch sử đơn sẽ được ẩn danh.
          Lịch sử đơn hàng vẫn được giữ. Tài khoản có vai trò nghiệp vụ hoặc đơn đang xử lý không thể xóa.
        </p>
        <form
          className="settings-form"
          onSubmit={(event) => {
            event.preventDefault();
            deleteAccount.mutate({
              currentPassword: deletePassword || undefined,
              confirmation: deleteConfirmation
            });
          }}
        >
          {profile?.hasPassword && (
            <label>Mật khẩu hiện tại
              <input
                type="password"
                value={deletePassword}
                onChange={(event) => setDeletePassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </label>
          )}
          <label>Nhập XOA TAI KHOAN để xác nhận
            <input
              value={deleteConfirmation}
              onChange={(event) => setDeleteConfirmation(event.target.value)}
              autoComplete="off"
              required
            />
          </label>
          {deleteAccount.error && <div className="notice error">{deleteAccount.error.message}</div>}
          <button
            className="button button-danger"
            disabled={deleteAccount.isPending || deleteConfirmation !== 'XOA TAI KHOAN'}
          >
            {deleteAccount.isPending ? 'Đang xóa...' : 'Vô hiệu hóa và xóa tài khoản'}
          </button>
        </form>
      </section>
    </section>
  );
}
