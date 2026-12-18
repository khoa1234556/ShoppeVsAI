import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { api, CartLine, Product, UserProfile } from './api';
import { AiChatPage } from './ai-chat';
import { ProductDetail } from './storefront';
import { AddressBookPage, CartPage, CheckoutPage, MyOrdersPage, OrderPage } from './shopping';
import { SellerProductPage, ShopOrdersPage, ShopProductsPage, ShopStaffPage } from './seller';
import { AdminBusinessPage, AffiliateLandingPage, AffiliatePage, ShopBusinessPage } from './business';
import { MessagesPage } from './chat';
import { NotificationsPage } from './notifications';
import { PromotionAdminPage, PromotionEventsPage } from './promotions';
import { VisualSearchPage } from './visual-search';
import { AccountSettingsPage, RoleDashboardPage } from './role-dashboard';
import { AdminApplicationsPage, MyApplicationsPage } from './applications';
import { AdminProductsPage } from './admin-products';
import { loadCart, saveCart } from './cart-storage';

function workspaceNavigation(profile: UserProfile) {
  const links: { to: string; label: string }[] = [{ to: '/', label: 'Tổng quan' }];
  const shopId = profile.activeWorkspace.id;

  if (profile.isPlatformAdmin) {
    links.push(
      { to: '/admin/products', label: 'Quản lý sản phẩm' },
      { to: '/admin/business', label: 'Quản trị sàn' },
      { to: '/admin/applications', label: 'Duyệt yêu cầu bán hàng và KOL' },
      { to: '/admin/promotion-events', label: 'Sự kiện' }
    );
  }
  if (profile.activeWorkspace.role === 'OWNER') {
    links.push(
      { to: `/shops/${shopId}/orders`, label: 'Đơn cửa hàng' },
      { to: `/shops/${shopId}/products`, label: 'Sản phẩm và kho' },
      { to: `/shops/${shopId}/products/new`, label: 'Đăng sản phẩm' },
      { to: `/shops/${shopId}/staff`, label: 'Nhân viên' },
      { to: `/shops/${shopId}/business`, label: 'Tài chính và voucher' }
    );
  }
  if (profile.affiliateStatus === 'APPROVED') {
    links.push({ to: '/affiliate', label: 'Kênh KOL' });
  }
  links.push(
    { to: '/messages', label: 'Tin nhắn cửa hàng' },
    { to: '/ai-chat', label: 'Chat với AI' },
    { to: '/notifications', label: 'Thông báo' },
    { to: '/settings', label: 'Cài đặt tài khoản' },
    { to: '/market', label: 'Gian hàng' }
  );
  return links;
}

function App() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartOwnerId, setCartOwnerId] = useState<string | null>(null);
  const [cartStorageError, setCartStorageError] = useState('');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const profile = useQuery({
    queryKey: ['me'],
    queryFn: api.me,
    retry: false
  });
  const logout = useMutation({
    mutationFn: api.logout,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['me'] });
      await queryClient.removeQueries({ queryKey: ['me'] });
    }
  });
  const changeWorkspace = useMutation({
    mutationFn: api.switchWorkspace,
    onSuccess: ({ user }) => queryClient.setQueryData(['me'], user)
  });
  const cartKey = profile.data?.id ?? 'guest';
  useEffect(() => {
    if (profile.isPending) return;
    try {
      setCart(loadCart(window.localStorage, cartKey));
      setCartStorageError('');
    } catch {
      setCart([]);
      setCartStorageError('Không thể đọc giỏ hàng đã lưu trong trình duyệt này.');
    }
    setCartOwnerId(cartKey);
  }, [cartKey, profile.isPending]);
  useEffect(() => {
    if (!cartOwnerId) return;
    try {
      saveCart(window.localStorage, cartOwnerId, cart);
      setCartStorageError('');
    } catch {
      setCartStorageError('Không thể lưu giỏ hàng. Hãy bật bộ nhớ trình duyệt hoặc kiểm tra dung lượng.');
    }
  }, [cart, cartOwnerId]);
  const isRolePortal = Boolean(profile.data && (
    profile.data.isPlatformAdmin
    || profile.data.isCourier
    || profile.data.activeWorkspace.role === 'OWNER'
    || profile.data.affiliateStatus === 'APPROVED'
  ));
  const isStorefront = !isRolePortal;
  const showCategoryStrip = isStorefront && (location.pathname === '/' || location.pathname === '/market');
  const searchProducts = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (location.pathname !== '/' && location.pathname !== '/market') navigate('/market');
  };
  const switchAccount = () => {
    logout.mutate(undefined, {
      onSuccess: async () => {
        queryClient.clear();
        await navigate('/login', { replace: true });
      }
    });
  };
  const addToCart = (line: CartLine) => {
    setCart((current) => {
      const existing = current.find((item) => item.variantId === line.variantId);
      if (!existing) return [...current, line];
      return current.map((item) => item.variantId === line.variantId
        ? { ...item, quantity: Math.min(item.stockQuantity, item.quantity + line.quantity) }
        : item);
    });
  };
  const removeFromCart = (variantId: string) => {
    setCart((current) => current.filter((item) => item.variantId !== variantId));
  };
  const changeCartQuantity = (variantId: string, quantity: number) => {
    setCart((current) => current.map((item) => item.variantId === variantId
      ? { ...item, quantity: Math.max(1, Math.min(item.stockQuantity, quantity)) }
      : item));
  };

  return (
    <div className={`app-shell min-h-screen${isRolePortal ? ' role-portal-shell' : ''}`}>
      <header className="topbar">
        <Link className="brand" to="/">shoppe<span>vs</span>ai</Link>
        {isRolePortal ? (
          <div className="topbar-actions portal-header-actions">
            {profile.data && (
              <label className="workspace-picker">
                <span>Không gian</span>
                <select
                  aria-label="Chọn không gian làm việc"
                  value={profile.data.activeWorkspace.id}
                  onChange={(event) => changeWorkspace.mutate(event.target.value)}
                  disabled={changeWorkspace.isPending}
                >
                  {profile.data.workspaces.map((workspace) => (
                    <option key={workspace.id} value={workspace.id}>{workspace.name}</option>
                  ))}
                </select>
              </label>
            )}
            <button className="button button-quiet" onClick={() => logout.mutate()}>Đăng xuất</button>
          </div>
        ) : (
          <div className="store-header-actions">
            <form className="header-search" onSubmit={searchProducts}>
              <span aria-hidden="true">⌕</span>
              <input
                value={catalogSearch}
                onChange={(event) => setCatalogSearch(event.target.value)}
                placeholder="Tìm sản phẩm..."
                aria-label="Tìm theo tên sản phẩm"
              />
              <button aria-label="Tìm kiếm">Tìm</button>
            </form>
            <Link className="header-icon-link image-search-link" to="/visual-search" aria-label="Tìm kiếm bằng ảnh" title="Tìm bằng ảnh">
              <span aria-hidden="true">▧</span><small>Tìm bằng ảnh</small>
            </Link>
            <Link className="header-icon-link header-cart" to="/cart" aria-label="Giỏ hàng" title="Giỏ hàng">
              <span aria-hidden="true">▱</span><i>{cart.reduce((sum, item) => sum + item.quantity, 0)}</i>
            </Link>
            <details className="account-dropdown">
              <summary aria-label="Mở menu tài khoản">
                {profile.data?.avatarUrl
                  ? <img src={api.mediaUrl(profile.data.avatarUrl)} alt="" />
                  : <span>{profile.data?.fullName.charAt(0) ?? '♡'}</span>}
              </summary>
              <div className="account-menu">
                {profile.data ? (
                  <>
                    <div className="account-menu-profile">
                      <strong>{profile.data.fullName}</strong>
                      <small>{profile.data.email}</small>
                    </div>
                    <Link to="/orders" onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}>Đơn mua</Link>
                    <Link to="/events" onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}>Sự kiện</Link>
                    <Link to="/notifications" onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}>Thông báo</Link>
                    <Link to="/messages" onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}>Tin nhắn</Link>
                    <Link to="/my-applications?type=SELLER" onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}>Đăng ký bán hàng</Link>
                    <Link to="/my-applications?type=KOL" onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}>Đăng ký KOL</Link>
                    <Link to="/my-applications" onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}>Yêu cầu của tôi</Link>
                    {profile.data.affiliateStatus === 'APPROVED' && <Link to="/affiliate">Không gian KOL</Link>}
                    <label className="account-workspace">
                      Không gian
                      <select
                        aria-label="Chọn không gian làm việc"
                        value={profile.data.activeWorkspace.id}
                        onChange={(event) => changeWorkspace.mutate(event.target.value)}
                        disabled={changeWorkspace.isPending}
                      >
                        {profile.data.workspaces.map((workspace) => (
                          <option key={workspace.id} value={workspace.id}>{workspace.name}</option>
                        ))}
                      </select>
                    </label>
                    <Link to="/settings" onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}>Cài đặt</Link>
                    <button onClick={() => logout.mutate()}>Đăng xuất</button>
                  </>
                ) : (
                  <>
                    <Link to="/login">Đăng nhập</Link>
                    <Link to="/register">Tạo tài khoản</Link>
                  </>
                )}
              </div>
            </details>
          </div>
        )}
      </header>
      {showCategoryStrip && (
        <CategoryStrip
          selectedCategoryId={selectedCategoryId}
          onSelect={setSelectedCategoryId}
        />
      )}
      <div className={`app-main${isRolePortal ? ' app-main-portal' : ''}`}>
        {isRolePortal && profile.data && (
          <aside className="portal-sidebar">
            <div className="portal-user">
              {profile.data.avatarUrl
                ? <img src={api.mediaUrl(profile.data.avatarUrl)} alt="" />
                : <span>{profile.data.fullName.charAt(0)}</span>}
              <div><strong>{profile.data.fullName}</strong><small>{profile.data.email}</small></div>
            </div>
            <nav className="portal-nav" aria-label="Điều hướng khu vực làm việc">
              {workspaceNavigation(profile.data).map((item, index) => (
                <NavLink
                  key={`${item.to}-${item.label}-${index}`}
                  to={item.to}
                  end={item.to === '/'}
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </aside>
        )}
        <main className="app-content">
          {cartStorageError && <div className="notice warning">{cartStorageError}</div>}
          {changeWorkspace.error && <div className="notice error">{changeWorkspace.error.message}</div>}
          {logout.error && <div className="notice error">{logout.error.message}</div>}
          <Routes>
          <Route path="/" element={isRolePortal ? <RoleDashboardPage profile={profile.data} /> : <Catalog search={catalogSearch} categoryId={selectedCategoryId} />} />
          <Route path="/market" element={<Catalog search={catalogSearch} categoryId={selectedCategoryId} />} />
          <Route path="/login" element={profile.data ? <Navigate to="/" replace /> : <Login />} />
          <Route path="/register" element={profile.data ? <Navigate to="/" replace /> : <Register />} />
          <Route path="/products/:productId" element={<ProductDetail addToCart={addToCart} />} />
          <Route path="/events" element={<PromotionEventsPage />} />
          <Route path="/visual-search" element={<VisualSearchPage />} />
          <Route path="/messages" element={
            <RequireAuthentication profilePending={profile.isPending} isAuthenticated={Boolean(profile.data)}>
              <MessagesPage profile={profile.data} />
            </RequireAuthentication>
          } />
          <Route path="/ai-chat" element={
            <RequireAuthentication profilePending={profile.isPending} isAuthenticated={Boolean(profile.data)}>
              <AiChatPage />
            </RequireAuthentication>
          } />
          <Route path="/my-applications" element={
            <RequireAuthentication profilePending={profile.isPending} isAuthenticated={Boolean(profile.data)}>
              <MyApplicationsPage />
            </RequireAuthentication>
          } />
          <Route path="/settings" element={
            <RequireAuthentication profilePending={profile.isPending} isAuthenticated={Boolean(profile.data)}>
              <AccountSettingsPage profile={profile.data} onSwitchAccount={switchAccount} />
            </RequireAuthentication>
          } />
          <Route path="/notifications" element={
            <RequireAuthentication profilePending={profile.isPending} isAuthenticated={Boolean(profile.data)}>
              <NotificationsPage profile={profile.data} />
            </RequireAuthentication>
          } />
          <Route path="/affiliate/links/:trackingCode" element={<AffiliateLandingPage />} />
          <Route path="/affiliate" element={
            <RequireAuthentication profilePending={profile.isPending} isAuthenticated={Boolean(profile.data)}>
              <AffiliatePage />
            </RequireAuthentication>
          } />
          <Route path="/admin/business" element={
            <RequireAuthentication profilePending={profile.isPending} isAuthenticated={Boolean(profile.data)}>
              <AdminBusinessPage profile={profile.data} />
            </RequireAuthentication>
          } />
          <Route path="/admin/applications" element={
            <RequireAuthentication profilePending={profile.isPending} isAuthenticated={Boolean(profile.data)}>
              {profile.data?.isPlatformAdmin ? <AdminApplicationsPage /> : <Navigate to="/" replace />}
            </RequireAuthentication>
          } />
          <Route path="/admin/products" element={
            <RequireAuthentication profilePending={profile.isPending} isAuthenticated={Boolean(profile.data)}>
              {profile.data?.isPlatformAdmin ? <AdminProductsPage /> : <Navigate to="/" replace />}
            </RequireAuthentication>
          } />
          <Route path="/admin/promotion-events" element={
            <RequireAuthentication profilePending={profile.isPending} isAuthenticated={Boolean(profile.data)}>
              <PromotionAdminPage profile={profile.data} />
            </RequireAuthentication>
          } />
          <Route path="/shops/:shopId/business" element={
            <RequireAuthentication profilePending={profile.isPending} isAuthenticated={Boolean(profile.data)}>
              <ShopBusinessPage profile={profile.data} />
            </RequireAuthentication>
          } />
          <Route path="/cart" element={
            <RequireAuthentication profilePending={profile.isPending} isAuthenticated={Boolean(profile.data)}>
              <CartPage items={cart} onRemove={removeFromCart} onQuantityChange={changeCartQuantity} />
            </RequireAuthentication>
          } />
          <Route path="/checkout" element={
            <RequireAuthentication profilePending={profile.isPending} isAuthenticated={Boolean(profile.data)}>
              <CheckoutPage
                items={cart}
                profile={profile.data}
                onRemove={removeFromCart}
                onQuantityChange={changeCartQuantity}
                clearCart={() => setCart([])}
              />
            </RequireAuthentication>
          } />
          <Route path="/orders" element={
            <RequireAuthentication profilePending={profile.isPending} isAuthenticated={Boolean(profile.data)}>
              <MyOrdersPage />
            </RequireAuthentication>
          } />
          <Route path="/orders/:orderId" element={
            <RequireAuthentication profilePending={profile.isPending} isAuthenticated={Boolean(profile.data)}>
              <OrderPage />
            </RequireAuthentication>
          } />
          <Route path="/addresses" element={
            <RequireAuthentication profilePending={profile.isPending} isAuthenticated={Boolean(profile.data)}>
              <AddressBookPage />
            </RequireAuthentication>
          } />
          <Route path="/shops/:shopId/products/new" element={<SellerProductPage profile={profile.data} />} />
          <Route path="/shops/:shopId/products/:productId/edit" element={<SellerProductPage profile={profile.data} />} />
          <Route path="/shops/:shopId/products" element={<ShopProductsPage profile={profile.data} />} />
          <Route path="/shops/:shopId/orders" element={<ShopOrdersPage profile={profile.data} />} />
          <Route path="/shops/:shopId/staff" element={<ShopStaffPage profile={profile.data} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
      {isStorefront && !['/login', '/register', '/ai-chat'].includes(location.pathname) && (
        <Link className="ai-chat-bubble" to="/ai-chat" aria-label="Mở Chat AI" title="Mở Chat AI">
          <span aria-hidden="true">✦</span><small>Chat AI</small>
        </Link>
      )}
      {/* <footer></footer> */}
    </div>
  );
}

function RequireAuthentication({
  profilePending,
  isAuthenticated,
  children
}: {
  profilePending: boolean;
  isAuthenticated: boolean;
  children: React.ReactNode;
}) {
  const location = useLocation();
  if (profilePending) return <div className="state-card page-state">Đang kiểm tra đăng nhập...</div>;
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: `${location.pathname}${location.search}` }} replace />;
  }
  return <>{children}</>;
}

function CategoryStrip({
  selectedCategoryId,
  onSelect
}: {
  selectedCategoryId: string;
  onSelect: (categoryId: string) => void;
}) {
  const categories = useQuery({ queryKey: ['categories'], queryFn: api.categories });
  return (
    <nav className="category-strip" aria-label="Danh mục sản phẩm">
      <button
        className={!selectedCategoryId ? 'active' : ''}
        aria-pressed={!selectedCategoryId}
        onClick={() => onSelect('')}
      >
        Tất cả
      </button>
      {categories.data?.map((category) => (
        <button
          key={category.id}
          className={selectedCategoryId === category.id ? 'active' : ''}
          aria-pressed={selectedCategoryId === category.id}
          onClick={() => onSelect(category.id)}
        >
          {category.name}
        </button>
      ))}
      {categories.isError && <span className="category-error">Không tải được danh mục: {categories.error.message}</span>}
    </nav>
  );
}

function Catalog({ search, categoryId }: { search: string; categoryId: string }) {
  const products = useQuery({
    queryKey: ['products', search, categoryId],
    queryFn: () => api.products(search, categoryId)
  });

  return (
      <section className="catalog-section">
        <div className="section-heading">
          <div><div className="eyebrow">SHOPPEVSAI</div><h2>{categoryId ? 'Sản phẩm theo danh mục' : 'Tất cả sản phẩm'}</h2></div>
          <div className="product-count">{products.data?.length ?? 0} sản phẩm</div>
        </div>
        {products.isPending ? <div className="state-card">Đang tải sản phẩm...</div> : null}
        {products.isError ? <div className="notice error">Không tải được sản phẩm: {products.error.message}</div> : null}
        {products.isSuccess && products.data.length === 0 ? <div className="state-card">Chưa tìm thấy sản phẩm phù hợp.</div> : null}
        {products.data && products.data.length > 0 && (
          <div className="product-grid">
            {products.data.map((product) => <ProductCard key={product.id} product={product} />)}
          </div>
        )}
      </section>
  );
}

function ProductCard({ product }: { product: Product }) {
  const variant = product.variants[0];
  const media = product.media?.[0];
  return (
    <Link className="product-card" to={`/products/${product.id}`}>
      <div className="product-art">
        {media?.type === 'VIDEO'
          ? <video src={api.mediaUrl(media.url)} muted playsInline />
          : media
            ? <img src={api.mediaUrl(media.url)} alt={product.name} />
            : <span>✦</span>}
        {!media && <span className="art-label">CURATED<br />GOODS</span>}
      </div>
      <div className="product-info">
        <div className="product-shop">{product.shop.name}</div>
        <h3>{product.name}</h3>
        <p>{product.description}</p>
        <div className="product-bottom">
          <strong>{variant ? new Intl.NumberFormat('vi-VN').format(variant.priceVnd) : 'Liên hệ'}{variant ? '₫' : ''}</strong>
          <span className={variant?.inStock ? 'stock' : 'stock out'}>{variant?.inStock ? `Còn ${variant.stockQuantity}` : 'Hết hàng'}</span>
        </div>
        {variant && <div className="sku">SKU · {variant.sku}</div>}
      </div>
    </Link>
  );
}

function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const oauthError = new URLSearchParams(location.search).get('oauthError');
  const accountDeleted = new URLSearchParams(location.search).get('accountDeleted') === '1';
  const oauthErrorMessage = oauthError === 'cancelled'
    ? 'Bạn đã hủy đăng nhập OAuth.'
    : oauthError === 'account'
      ? 'Email đã có tài khoản. Hãy đăng nhập bằng mật khẩu hiện có.'
      : oauthError
        ? 'Đăng nhập OAuth chưa hoàn tất. Hãy thử lại hoặc đăng nhập bằng email.'
        : '';
  const returnTo = (location.state as { from?: unknown } | null)?.from;
  const loginSchema = z.object({
    email: z.string().email('Email không hợp lệ.'),
    password: z.string().min(8, 'Mật khẩu cần ít nhất 8 ký tự.')
  });
  type LoginValues = z.infer<typeof loginSchema>;
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: 'owner@demo.local', password: 'Demo123!' }
  });
  const login = useMutation({
    mutationFn: (values: LoginValues) => api.login(values.email, values.password),
    onSuccess: async ({ user }) => {
      queryClient.setQueryData(['me'], user);
      await navigate(typeof returnTo === 'string' && returnTo.startsWith('/') ? returnTo : '/');
    }
  });
  return (
    <section className="login-wrap">
      <form className="login-card" onSubmit={form.handleSubmit((values) => login.mutate(values))}>
        <div className="eyebrow">CHÀO MỪNG BẠN TRỞ LẠI</div>
        <h1>Đăng nhập</h1>
        <p>Đăng nhập để chuyển đổi không gian làm việc của bạn.</p>
        {accountDeleted && <div className="notice success">Tài khoản đã được vô hiệu hóa và ẩn danh. Lịch sử đơn hàng vẫn được lưu.</div>}
        <label>Email<input type="email" autoComplete="username" {...form.register('email')} /></label>
        {form.formState.errors.email && <div className="field-error">{form.formState.errors.email.message}</div>}
        <label>Mật khẩu<input type="password" autoComplete="current-password" {...form.register('password')} /></label>
        {form.formState.errors.password && <div className="field-error">{form.formState.errors.password.message}</div>}
        {login.error && <div className="notice error">{login.error.message}</div>}
        <button className="button button-primary full-width" disabled={login.isPending}>{login.isPending ? 'Đang đăng nhập...' : 'Đăng nhập'}</button>
        {oauthErrorMessage && <div className="notice error">{oauthErrorMessage}</div>}
        <div className="oauth-actions">
          <a className="button button-quiet full-width" href={api.oauthUrl('google')}>Tiếp tục với Google</a>
          <a className="button button-quiet full-width" href={api.oauthUrl('facebook')}>Tiếp tục với Facebook</a>
        </div>
        <p className="account-link">Chưa có tài khoản? <Link className="inline-link" to="/register">Đăng ký ngay</Link></p>
        <div className="demo-hint">Demo local: owner@demo.local / Demo123!</div>
      </form>
    </section>
  );
}

function Register() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const schema = z.object({
    fullName: z.string().min(2, 'Nhập họ và tên.').max(120),
    email: z.string().email('Email không hợp lệ.'),
    password: z.string().min(8, 'Mật khẩu cần ít nhất 8 ký tự.')
  });
  type RegisterValues = z.infer<typeof schema>;
  const form = useForm<RegisterValues>({
    resolver: zodResolver(schema),
    defaultValues: { fullName: '', email: '', password: '' }
  });
  const register = useMutation({
    mutationFn: (values: RegisterValues) => api.register(values),
    onSuccess: async ({ user }) => {
      queryClient.setQueryData(['me'], user);
      await navigate('/');
    }
  });

  return (
    <section className="login-wrap">
      <form className="login-card" onSubmit={form.handleSubmit((values) => register.mutate(values))}>
        <div className="eyebrow">TẠO TÀI KHOẢN MỚI</div>
        <h1>Đăng ký</h1>
        <p>Tạo tài khoản để lưu địa chỉ và theo dõi đơn hàng.</p>
        <label>Họ và tên<input autoComplete="name" {...form.register('fullName')} /></label>
        {form.formState.errors.fullName && <div className="field-error">{form.formState.errors.fullName.message}</div>}
        <label>Email<input type="email" autoComplete="email" {...form.register('email')} /></label>
        {form.formState.errors.email && <div className="field-error">{form.formState.errors.email.message}</div>}
        <label>Mật khẩu<input type="password" autoComplete="new-password" {...form.register('password')} /></label>
        {form.formState.errors.password && <div className="field-error">{form.formState.errors.password.message}</div>}
        {register.error && <div className="notice error">{register.error.message}</div>}
        <button className="button button-primary full-width" disabled={register.isPending}>
          {register.isPending ? 'Đang tạo tài khoản...' : 'Đăng ký'}
        </button>
        <div className="oauth-actions">
          <a className="button button-quiet full-width" href={api.oauthUrl('google')}>Đăng ký với Google</a>
          <a className="button button-quiet full-width" href={api.oauthUrl('facebook')}>Đăng ký với Facebook</a>
        </div>
        <p className="oauth-note">Tài khoản mạng xã hội được tạo sau lần xác nhận đầu tiên.</p>
        <p className="account-link">Đã có tài khoản? <Link className="inline-link" to="/login">Đăng nhập</Link></p>
      </form>
    </section>
  );
}

export default App;
