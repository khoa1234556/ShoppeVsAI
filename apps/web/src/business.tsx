import { FormEvent, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, Product, UserProfile, VoucherInput } from './api';

const formatVnd = (amount: number) => `${new Intl.NumberFormat('vi-VN').format(amount)}₫`;

function VoucherHelp({ label, children }: { label: string; children: string }) {
  const [open, setOpen] = useState(false);
  return <span className={`voucher-help${open ? ' is-open' : ''}`}>
    <span className="voucher-help-trigger" role="button" tabIndex={0} aria-label={`Giải thích ${label}`} aria-expanded={open}
      onClick={(event) => { event.preventDefault(); setOpen(!open); }}
      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setOpen(!open); } if (event.key === 'Escape') setOpen(false); }}
      onBlur={() => setOpen(false)}>?</span>
    <span className="voucher-help-content">{children}</span>
  </span>;
}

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

function VoucherForm({ onSave, balance, disabled = false }: {
  onSave: (voucher: VoucherInput) => void;
  balance?: { remainingUses: number; remainingBudgetVnd: number };
  disabled?: boolean;
}) {
  const [discountType, setDiscountType] = useState<'PERCENTAGE' | 'FIXED'>('PERCENTAGE');
  const [uses, setUses] = useState('');
  const [budget, setBudget] = useState('');
  const [maxDiscount, setMaxDiscount] = useState('');
  const [discountValue, setDiscountValue] = useState('');
  const usesExceeded = balance !== undefined && Number(uses) > balance.remainingUses;
  const budgetExceeded = balance !== undefined && Number(budget) > balance.remainingBudgetVnd;
  const maximumPerUse = discountType === 'FIXED'
    ? (Number(maxDiscount) > 0 ? Math.min(Number(discountValue), Number(maxDiscount)) : Number(discountValue))
    : Number(maxDiscount);
  const fullBudget = Number(uses) * maximumPerUse;
  return (
    <form className="seller-form" onSubmit={(event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (disabled || usesExceeded || budgetExceeded) return;
      onSave(voucherInput(event.currentTarget));
    }}>
      <div className="seller-form-grid">
        <label><span>Mã voucher <VoucherHelp label="mã voucher">Mã khách nhập khi thanh toán, ví dụ SALE20. Dùng 3–80 chữ cái, chữ số, dấu gạch ngang hoặc gạch dưới.</VoucherHelp></span><input name="code" required minLength={3} maxLength={80} /></label>
        <label><span>Tên chương trình <VoucherHelp label="tên chương trình">Tên giúp bạn nhận biết voucher, ví dụ Sale Noel. Tên này khác với mã khách nhập.</VoucherHelp></span><input name="name" required minLength={2} maxLength={120} /></label>
        <label><span>Loại giảm <VoucherHelp label="loại giảm">Chọn giảm theo phần trăm giá trị sản phẩm đủ điều kiện hoặc giảm một số tiền cố định.</VoucherHelp></span>
          <select name="discountType" value={discountType} onChange={(event) => setDiscountType(event.target.value === 'FIXED' ? 'FIXED' : 'PERCENTAGE')}>
            <option value="PERCENTAGE">Phần trăm</option>
            <option value="FIXED">Số tiền cố định</option>
          </select>
        </label>
        <label><span>Giá trị giảm <VoucherHelp label="giá trị giảm">Nếu chọn phần trăm, nhập 20 để giảm 20%. Nếu chọn số tiền cố định, nhập 20000 để giảm 20.000₫.</VoucherHelp></span><input name="discountValue" type="number" min={1} max={discountType === 'PERCENTAGE' ? 100 : undefined} required value={discountValue} onChange={(event) => setDiscountValue(event.target.value)} />
          <small>Phần trăm nhập số từ 1 đến 100; mức tiền nhập theo đồng.</small>
        </label>
        <label><span>Giảm tối đa mỗi lượt (₫) <VoucherHelp label="giảm tối đa mỗi lượt">Giới hạn tiền giảm cho mỗi lần dùng. Ví dụ giảm 20%, tối đa 100.000₫ thì đơn đủ điều kiện 1.000.000₫ chỉ được giảm 100.000₫.</VoucherHelp></span><input name="maxDiscountVnd" type="number" min={1} value={maxDiscount} onChange={(event) => setMaxDiscount(event.target.value)} /><small>Để trống nếu không giới hạn mức giảm mỗi lượt.</small></label>
        <label><span>Đơn giá tối thiểu từng sản phẩm (₫) <VoucherHelp label="đơn giá tối thiểu từng sản phẩm">Chỉ sản phẩm có đơn giá từ mức này trở lên mới được tính giảm. Ví dụ nhập 100.000₫ thì sản phẩm giá 80.000₫ không được tính, dù mua nhiều cái. Nhập 0 để không giới hạn.</VoucherHelp></span><input name="minimumProductPriceVnd" type="number" min={0} defaultValue={0} /></label>
        <label><span>Tổng hàng tối thiểu (₫) <VoucherHelp label="tổng hàng tối thiểu">Tổng tiền sản phẩm đủ điều kiện phải đạt mức này, chưa tính phí giao hàng. Ví dụ đặt 300.000₫ thì tổng đủ điều kiện 250.000₫ chưa dùng được voucher. Nhập 0 để không yêu cầu mức tối thiểu.</VoucherHelp></span><input name="minimumSubtotalVnd" type="number" min={0} defaultValue={0} /></label>
        <label><span>Số lượt tối đa <VoucherHelp label="số lượt tối đa">Tổng số lần tất cả khách có thể dùng voucher. Ví dụ 50 lượt nghĩa là tối đa 50 lần áp dụng, tùy ngân sách còn lại.</VoucherHelp></span><input name="maxUses" type="number" min={1} required value={uses} onChange={(event) => setUses(event.target.value)} aria-invalid={usesExceeded} />{usesExceeded && <small>Vượt số dư {Number(uses) - balance!.remainingUses} lượt.</small>}</label>
        <label><span>Lượt tối đa mỗi khách <VoucherHelp label="lượt tối đa mỗi khách">Giới hạn số lần một khách được dùng voucher. Ví dụ nhập 1 thì mỗi tài khoản chỉ dùng được một lần.</VoucherHelp></span><input name="maxUsesPerUser" type="number" min={1} defaultValue={1} /></label>
        <label><span>Ngân sách (₫) <VoucherHelp label="ngân sách">Tổng số tiền dành cho voucher. Ví dụ 4.700.000₫ là tổng tiền giảm tối đa cho tất cả khách; voucher có thể hết ngân sách trước khi hết lượt.</VoucherHelp></span><input name="budgetVnd" type="number" min={1} required value={budget} onChange={(event) => setBudget(event.target.value)} aria-invalid={budgetExceeded} />
          <small>Toàn bộ ngân sách này được dành từ số dư gói khi tạo voucher.</small>
          {budgetExceeded && <small>Vượt số dư {formatVnd(Number(budget) - balance!.remainingBudgetVnd)}.</small>}
        </label>
        <label><span>Bắt đầu <VoucherHelp label="ngày bắt đầu">Voucher bắt đầu có hiệu lực từ 00:00 của ngày đã chọn theo múi giờ trên thiết bị của bạn.</VoucherHelp></span><input name="startsAt" type="date" required /></label>
        <label><span>Kết thúc <VoucherHelp label="ngày kết thúc">Voucher có hiệu lực đến hết ngày đã chọn theo múi giờ trên thiết bị của bạn, trừ khi đã hết lượt hoặc ngân sách.</VoucherHelp></span><input name="endsAt" type="date" required /></label>
      </div>
      {Number(uses) > 0 && fullBudget > 0 && <div className="notice">Nếu cả {Number(uses)} lượt đều giảm tối đa, cần {formatVnd(fullBudget)}. Ngân sách thấp hơn vẫn được phép, nhưng voucher có thể hết ngân sách trước khi hết lượt.</div>}
      {discountType === 'PERCENTAGE' && Number(uses) > 0 && !Number(maxDiscount) && <div className="notice">Nhập mức giảm tối đa mỗi lượt để ước tính ngân sách cho tất cả lượt.</div>}
      <button className="button button-primary" disabled={disabled || usesExceeded || budgetExceeded}>Tạo voucher</button>
    </form>
  );
}

export function ShopBusinessPage({ profile }: { profile?: UserProfile }) {
  const { shopId = '' } = useParams();
  const queryClient = useQueryClient();
  const packages = useQuery({ queryKey: ['voucher-packages'], queryFn: api.voucherPackages });
  const vouchers = useQuery({ queryKey: ['shop-vouchers', shopId], queryFn: () => api.shopVouchers(shopId), enabled: Boolean(shopId) });
  const balance = useQuery({ queryKey: ['shop-voucher-balance', shopId], queryFn: () => api.shopVoucherBalance(shopId), enabled: Boolean(shopId) });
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
      void queryClient.invalidateQueries({ queryKey: ['shop-voucher-balance', shopId] });
    },
    onError: () => void queryClient.invalidateQueries({ queryKey: ['shop-voucher-balance', shopId] })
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
        {balance.isLoading && <div className="notice">Đang tải số dư gói voucher...</div>}
        {balance.isError && <div className="notice error">Không thể tải số dư gói voucher: {balance.error.message} <button type="button" onClick={() => void balance.refetch()}>Thử lại</button></div>}
        {balance.data && <div className="notice">Số dư gói: <strong>{balance.data.remainingUses} lượt</strong> · Ngân sách còn <strong>{formatVnd(balance.data.remainingBudgetVnd)}</strong>. {balance.data.remainingUses === 0 || balance.data.remainingBudgetVnd === 0 ? 'Hãy yêu cầu mua gói và chờ sàn xác nhận để được cấp số dư.' : 'Số lượt và ngân sách nhập bên dưới sẽ được dành riêng cho voucher này.'}</div>}
        <VoucherForm onSave={(voucher) => createVoucher.mutate(voucher)} balance={balance.data} disabled={!balance.data || createVoucher.isPending} />
        {createVoucher.isSuccess && <div className="notice success">Đã tạo voucher thành công. Số dư gói đã được cập nhật.</div>}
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
