import { FormEvent, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, Product, UserProfile, VoucherInput } from './api';

const formatVnd = (amount: number) => `${new Intl.NumberFormat('vi-VN').format(amount)}₫`;

function voucherInput(form: HTMLFormElement): VoucherInput {
  const data = new FormData(form);
  const optionalNumber = (key: string) => {
    const value = String(data.get(key) ?? '').trim();
    return value ? Number(value) : undefined;
  };
  const date = (key: string) => {
    const value = String(data.get(key) ?? '');
    const time = key === 'endsAt' ? '23:59:59.999' : '00:00:00';
    return new Date(`${value}T${time}`).toISOString();
  };
  const discountType = String(data.get('discountType')) as VoucherInput['discountType'];
  return {
    code: String(data.get('code') ?? '').trim().toUpperCase(),
    name: String(data.get('name') ?? '').trim(),
    discountType,
    discountValue: Number(data.get('discountValue')) * (discountType === 'PERCENTAGE' ? 100 : 1),
    maxDiscountVnd: optionalNumber('maxDiscountVnd'),
    minimumProductPriceVnd: optionalNumber('minimumProductPriceVnd'),
    minimumSubtotalVnd: optionalNumber('minimumSubtotalVnd'),
    maxUses: Number(data.get('maxUses')),
    maxUsesPerUser: optionalNumber('maxUsesPerUser'),
    budgetVnd: Number(data.get('budgetVnd')),
    startsAt: date('startsAt'),
    endsAt: date('endsAt')
  };
}

function VoucherForm({ onSave }: { onSave: (voucher: VoucherInput) => void }) {
  const [discountType, setDiscountType] = useState<'PERCENTAGE' | 'FIXED'>('PERCENTAGE');
  return (
    <form className="seller-form" onSubmit={(event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      onSave(voucherInput(event.currentTarget));
    }}>
      <div className="seller-form-grid">
        <label>Mã voucher<input name="code" required minLength={3} maxLength={80} /></label>
        <label>Tên chương trình<input name="name" required minLength={2} maxLength={120} /></label>
        <label>Loại giảm
          <select name="discountType" value={discountType} onChange={(event) => setDiscountType(event.target.value === 'FIXED' ? 'FIXED' : 'PERCENTAGE')}>
            <option value="PERCENTAGE">Phần trăm</option>
            <option value="FIXED">Số tiền cố định</option>
          </select>
        </label>
        <label>Giá trị giảm<input name="discountValue" type="number" min={1} max={discountType === 'PERCENTAGE' ? 100 : undefined} required />
          <small>Phần trăm nhập số từ 1 đến 100; mức tiền nhập theo đồng.</small>
        </label>
        <label>Giảm tối đa (₫)<input name="maxDiscountVnd" type="number" min={1} /></label>
        <label>Đơn giá tối thiểu từng sản phẩm (₫)<input name="minimumProductPriceVnd" type="number" min={0} defaultValue={0} /></label>
        <label>Tổng hàng tối thiểu (₫)<input name="minimumSubtotalVnd" type="number" min={0} defaultValue={0} /></label>
        <label>Số lượt tối đa<input name="maxUses" type="number" min={1} required /></label>
        <label>Lượt tối đa mỗi khách<input name="maxUsesPerUser" type="number" min={1} defaultValue={1} /></label>
        <label>Ngân sách (₫)<input name="budgetVnd" type="number" min={1} required /></label>
        <label>Bắt đầu<input name="startsAt" type="date" required /></label>
        <label>Kết thúc<input name="endsAt" type="date" required /></label>
      </div>
      <button className="button button-primary">Tạo voucher</button>
    </form>
  );
}

export function ShopBusinessPage({ profile }: { profile?: UserProfile }) {
  const { shopId = '' } = useParams();
  const queryClient = useQueryClient();
  const packages = useQuery({ queryKey: ['voucher-packages'], queryFn: api.voucherPackages });
  const vouchers = useQuery({ queryKey: ['shop-vouchers', shopId], queryFn: () => api.shopVouchers(shopId), enabled: Boolean(shopId) });
  const finance = useQuery({ queryKey: ['shop-finance', shopId], queryFn: () => api.shopFinance(shopId), enabled: Boolean(shopId) });
  const purchase = useMutation({
    mutationFn: (packageId: string) => api.purchaseVoucherPackage(shopId, packageId, crypto.randomUUID()),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['voucher-packages'] })
  });
  const createVoucher = useMutation({
    mutationFn: (input: VoucherInput) => api.createShopVoucher(shopId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['shop-vouchers', shopId] });
      void queryClient.invalidateQueries({ queryKey: ['shop-finance', shopId] });
    }
  });
  const ownsShop = profile?.activeWorkspace.id === shopId && profile.activeWorkspace.role === 'OWNER';
  if (!ownsShop) return <div className="notice error page-state">Chỉ chủ cửa hàng hiện tại mới được quản lý voucher và tài chính.</div>;

  return (
    <section className="page-section">
      <div className="eyebrow">KINH DOANH CỬA HÀNG</div>
      <h1 className="page-title">Voucher và tài chính</h1>
      {finance.data && (
        <div className="order-overview">
          <div><span>Doanh số</span><strong>{formatVnd(finance.data.salesVnd)}</strong></div>
          <div><span>Voucher cửa hàng</span><strong>{formatVnd(finance.data.voucherCostVnd)}</strong></div>
          <div><span>Phí sàn</span><strong>{formatVnd(finance.data.platformFeeVnd)}</strong></div>
          <div><span>Phải trả cửa hàng</span><strong>{formatVnd(finance.data.payableVnd)}</strong></div>
        </div>
      )}
      {finance.isError && <div className="notice error">{finance.error.message}</div>}
      <section className="catalog-section">
        <h2>Mua gói voucher</h2>
        {packages.data?.map((voucherPackage) => (
          <div className="summary-item" key={voucherPackage.id}>
            <span>{voucherPackage.name}<small>{voucherPackage.voucherUses} lượt · ngân sách {formatVnd(voucherPackage.discountBudgetVnd)}</small></span>
            <strong>{formatVnd(voucherPackage.purchasePriceVnd)}</strong>
            <button className="button button-quiet" disabled={purchase.isPending} onClick={() => purchase.mutate(voucherPackage.id)}>Yêu cầu mua</button>
          </div>
        ))}
        {purchase.isSuccess && <div className="notice success">Đã gửi yêu cầu mua. Gói được cấp sau khi sàn xác nhận thanh toán.</div>}
        {purchase.error && <div className="notice error">{purchase.error.message}</div>}
      </section>
      <section className="catalog-section">
        <h2>Phát hành voucher</h2>
        <VoucherForm onSave={(voucher) => createVoucher.mutate(voucher)} />
        {createVoucher.error && <div className="notice error">{createVoucher.error.message}</div>}
      </section>
      <section className="catalog-section">
        <h2>Voucher hiện có</h2>
        {vouchers.data?.map((voucher) => (
          <div className="summary-item" key={voucher.id}>
            <span>{voucher.code} · {voucher.name}<small>{voucher.usedCount}/{voucher.maxUses} lượt · ngân sách {formatVnd(voucher.budgetVnd)}</small></span>
            <strong>{voucher.discountType === 'PERCENTAGE' ? `${voucher.discountValue / 100}%` : formatVnd(voucher.discountValue)}</strong>
          </div>
        ))}
        {vouchers.isError && <div className="notice error">{vouchers.error.message}</div>}
      </section>
    </section>
  );
}

export function AffiliatePage() {
  const queryClient = useQueryClient();
  const profile = useQuery({ queryKey: ['affiliate-profile'], queryFn: api.getAffiliateProfile });
  const products = useQuery({ queryKey: ['products', 'affiliate'], queryFn: () => api.products('') });
  const links = useQuery({ queryKey: ['affiliate-links'], queryFn: api.affiliateLinks });
  const commissions = useQuery({ queryKey: ['affiliate-commissions'], queryFn: api.affiliateCommissions });
  const createLink = useMutation({
    mutationFn: api.createAffiliateLink,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['affiliate-links'] })
  });
  const approved = profile.data?.status === 'APPROVED';

  return (
    <section className="page-section">
      <div className="eyebrow">NHÀ SÁNG TẠO · TIẾP THỊ LIÊN KẾT</div>
      <h1 className="page-title">Kênh KOL</h1>
      {!profile.data && <Link className="button button-primary button-link" to="/my-applications">Đăng ký làm KOL</Link>}
      {profile.data && <div className="notice">{profile.data.status === 'APPROVED' ? 'Hồ sơ đã được duyệt.' : `Trạng thái hồ sơ: ${profile.data.status}`}</div>}
      {approved && (
        <>
          <form className="seller-form" onSubmit={(event) => {
            event.preventDefault();
            const productId = String(new FormData(event.currentTarget).get('productId') ?? '');
            if (productId) createLink.mutate(productId);
          }}>
            <label>Sản phẩm
              <select name="productId" required>
                {products.data?.map((product: Product) => <option key={product.id} value={product.id}>{product.name}</option>)}
              </select>
            </label>
            <button className="button button-primary" disabled={createLink.isPending}>Tạo link tiếp thị</button>
          </form>
          {createLink.error && <div className="notice error">{createLink.error.message}</div>}
          <section className="catalog-section">
            <h2>Link của bạn</h2>
            {links.data?.map((link) => (
              <div className="summary-item" key={link.id}>
                <span>{link.product.name}<small>{window.location.origin}/affiliate/links/{link.trackingCode} · {link.clickCount} lượt nhấp</small></span>
              </div>
            ))}
          </section>
          <section className="catalog-section">
            <h2>Hoa hồng</h2>
            {commissions.data?.map((commission) => (
              <div className="summary-item" key={commission.id}>
                <span>{commission.orderItem.productName}<small>{commission.status} · khả dụng từ {new Date(commission.availableAt).toLocaleDateString('vi-VN')}</small></span>
                <strong>{formatVnd(commission.amountVnd)}</strong>
              </div>
            ))}
          </section>
        </>
      )}
    </section>
  );
}

export function AdminBusinessPage({ profile }: { profile?: UserProfile }) {
  const queryClient = useQueryClient();
  const finance = useQuery({ queryKey: ['platform-finance'], queryFn: api.platformFinance, enabled: Boolean(profile?.isPlatformAdmin) });
  const affiliates = useQuery({ queryKey: ['pending-affiliates'], queryFn: api.pendingAffiliateProfiles, enabled: Boolean(profile?.isPlatformAdmin) });
  const purchases = useQuery({ queryKey: ['pending-package-purchases'], queryFn: api.pendingVoucherPackagePurchases, enabled: Boolean(profile?.isPlatformAdmin) });
  const payable = useQuery({ queryKey: ['payable-commissions'], queryFn: api.payableAffiliateCommissions, enabled: Boolean(profile?.isPlatformAdmin) });
  const createVoucher = useMutation({ mutationFn: api.createPlatformVoucher });
  const createPackage = useMutation({
    mutationFn: (form: HTMLFormElement) => {
      const data = new FormData(form);
      return api.createVoucherPackage({
        name: String(data.get('name') ?? ''),
        purchasePriceVnd: Number(data.get('purchasePriceVnd')),
        discountBudgetVnd: Number(data.get('discountBudgetVnd')),
        voucherUses: Number(data.get('voucherUses'))
      });
    }
  });
  const approve = useMutation({
    mutationFn: api.approveAffiliate,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['pending-affiliates'] })
  });
  const confirmPurchase = useMutation({
    mutationFn: api.confirmVoucherPackagePurchase,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['pending-package-purchases'] });
      void queryClient.invalidateQueries({ queryKey: ['platform-finance'] });
    }
  });
  const pay = useMutation({
    mutationFn: api.payAffiliateCommission,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['payable-commissions'] });
      void queryClient.invalidateQueries({ queryKey: ['platform-finance'] });
    }
  });
  if (!profile?.isPlatformAdmin) return <div className="notice error page-state">Chỉ quản trị viên nền tảng được truy cập.</div>;
  return (
    <section className="page-section">
      <div className="eyebrow">QUẢN TRỊ SÀN</div>
      <h1 className="page-title">Khuyến mãi và tài chính</h1>
      {finance.data && (
        <div className="order-overview">
          <div><span>Phí sàn</span><strong>{formatVnd(finance.data.platformFeeVnd)}</strong></div>
          <div><span>Voucher sàn</span><strong>{formatVnd(finance.data.platformVoucherCostVnd)}</strong></div>
          <div><span>Hoa hồng KOL</span><strong>{formatVnd(finance.data.affiliateCostVnd)}</strong></div>
          <div><span>Chênh lệch vận chuyển</span><strong>{formatVnd(finance.data.shippingMarginVnd)}</strong></div>
          <div><span>Doanh thu gói voucher</span><strong>{formatVnd(finance.data.packageRevenueVnd)}</strong></div>
          <div><span>Kết quả sàn</span><strong>{formatVnd(finance.data.netPlatformResultVnd)}</strong></div>
        </div>
      )}
      {finance.isError && <div className="notice error">{finance.error.message}</div>}
      <section className="catalog-section">
        <h2>Phát hành voucher sàn</h2>
        <VoucherForm onSave={(voucher) => createVoucher.mutate(voucher)} />
        {createVoucher.error && <div className="notice error">{createVoucher.error.message}</div>}
      </section>
      <section className="catalog-section">
        <h2>Tạo gói voucher</h2>
        <form className="seller-form" onSubmit={(event) => {
          event.preventDefault();
          createPackage.mutate(event.currentTarget);
        }}>
          <label>Tên gói<input name="name" required /></label>
          <label>Giá bán (₫)<input name="purchasePriceVnd" type="number" min={1} required /></label>
          <label>Ngân sách ưu đãi (₫)<input name="discountBudgetVnd" type="number" min={1} required /></label>
          <label>Số lượt voucher<input name="voucherUses" type="number" min={1} required /></label>
          <button className="button button-primary">Tạo gói</button>
        </form>
        {createPackage.error && <div className="notice error">{createPackage.error.message}</div>}
      </section>
      <section className="catalog-section">
        <h2>Gói đang chờ thanh toán</h2>
        {purchases.data?.map((purchase) => (
          <div className="summary-item" key={purchase.id}>
            <span>{purchase.shop.name} · {purchase.package.name}<small>{formatVnd(purchase.package.purchasePriceVnd)}</small></span>
            <button className="button button-quiet" onClick={() => confirmPurchase.mutate(purchase.id)}>Xác nhận đã nhận tiền</button>
          </div>
        ))}
        {confirmPurchase.error && <div className="notice error">{confirmPurchase.error.message}</div>}
      </section>
      <section className="catalog-section">
        <h2>Hồ sơ KOL cần duyệt</h2>
        {affiliates.data?.map((affiliate) => (
          <div className="summary-item" key={affiliate.userId}>
            <span>{affiliate.user.fullName}<small>{affiliate.user.email}</small></span>
            <button className="button button-quiet" onClick={() => approve.mutate(affiliate.userId)}>Duyệt</button>
          </div>
        ))}
        {approve.error && <div className="notice error">{approve.error.message}</div>}
      </section>
      <section className="catalog-section">
        <h2>Hoa hồng chờ thanh toán</h2>
        {payable.data?.map((commission) => (
          <div className="summary-item" key={commission.id}>
            <span>{commission.affiliate.fullName} · {commission.orderItem.productName}<small>{commission.affiliate.email}</small></span>
            <strong>{formatVnd(commission.amountVnd)}</strong>
            <button className="button button-quiet" onClick={() => pay.mutate(commission.id)}>Đã thanh toán</button>
          </div>
        ))}
        {pay.error && <div className="notice error">{pay.error.message}</div>}
      </section>
    </section>
  );
}

export function AffiliateLandingPage() {
  const { trackingCode = '' } = useParams();
  const navigate = useNavigate();
  const click = useQuery({
    queryKey: ['affiliate-click', trackingCode],
    queryFn: () => api.trackAffiliateClick(trackingCode),
    enabled: Boolean(trackingCode),
    retry: false
  });
  useEffect(() => {
    if (click.data) {
      void navigate(`/products/${click.data.productId}?ref=${encodeURIComponent(click.data.trackingCode)}`, { replace: true });
    }
  }, [click.data, navigate]);
  if (click.data) {
    return <div className="state-card page-state">Đang mở sản phẩm...</div>;
  }
  if (click.isError) return <div className="notice error page-state">{click.error.message}</div>;
  return <div className="state-card page-state">Đang kiểm tra link tiếp thị...</div>;
}
