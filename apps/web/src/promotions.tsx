import { FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  api,
  CreatePromotionEventInput,
  PromotionEvent,
  PromotionEventOptions,
  UserProfile
} from './api';

const formatVnd = (amount: number) => `${new Intl.NumberFormat('vi-VN').format(amount)}₫`;

function selectedValues(form: HTMLFormElement, name: string) {
  const field = form.elements.namedItem(name);
  return field instanceof HTMLSelectElement
    ? Array.from(field.selectedOptions).map((option) => option.value)
    : [];
}

function promotionInput(form: HTMLFormElement): CreatePromotionEventInput {
  const data = new FormData(form);
  return {
    name: String(data.get('name') ?? '').trim(),
    description: String(data.get('description') ?? '').trim() || undefined,
    startsAt: new Date(String(data.get('startsAt'))).toISOString(),
    endsAt: new Date(String(data.get('endsAt'))).toISOString(),
    shopIds: selectedValues(form, 'shopIds'),
    productIds: selectedValues(form, 'productIds'),
    voucherIds: selectedValues(form, 'voucherIds')
  };
}

function EventProductCard({ product }: { product: PromotionEvent['products'][number] }) {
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
      </div>
      <div className="product-info">
        <div className="product-shop">{product.shop.name}</div>
        <h3>{product.name}</h3>
        <div className="product-bottom">
          <strong>{variant ? formatVnd(variant.priceVnd) : 'Liên hệ'}</strong>
          <span className={variant?.inStock ? 'stock' : 'stock out'}>
            {variant?.inStock ? `Còn ${variant.stockQuantity}` : 'Hết hàng'}
          </span>
        </div>
      </div>
    </Link>
  );
}

function EventCard({ event }: { event: PromotionEvent }) {
  return (
    <article className="catalog-section">
      <div className="section-heading">
        <div>
          <div className="eyebrow">
            {new Date(event.startsAt).toLocaleString('vi-VN')} – {new Date(event.endsAt).toLocaleString('vi-VN')}
          </div>
          <h2>{event.name}</h2>
        </div>
        <div className="product-count">{event.products.length} sản phẩm</div>
      </div>
      {event.description && <p>{event.description}</p>}
      {event.shops.length > 0 && <p className="product-shop">Cửa hàng tham gia: {event.shops.map((shop) => shop.name).join(' · ')}</p>}
      {event.vouchers.length > 0 && (
        <div className="notice">
          Voucher áp dụng sự kiện: {event.vouchers.map((voucher) => (
            <strong key={voucher.id} style={{ marginRight: 12 }}>
              {voucher.code}
              {voucher.discountType === 'PERCENTAGE'
                ? ` · giảm ${voucher.discountValue! / 100}%`
                : voucher.discountType === 'FIXED'
                  ? ` · giảm ${formatVnd(voucher.discountValue!)}`
                  : ''}
            </strong>
          ))}
          <small>Nhập mã tại bước thanh toán. Hệ thống sẽ kiểm tra điều kiện voucher theo giỏ hàng.</small>
        </div>
      )}
      {event.products.length
        ? <div className="product-grid">{event.products.map((product) => <EventProductCard key={product.id} product={product} />)}</div>
        : <div className="state-card">Sự kiện chưa có sản phẩm đang bán.</div>}
    </article>
  );
}

export function PromotionEventsPage() {
  const events = useQuery({ queryKey: ['promotion-events'], queryFn: api.promotionEvents });
  return (
    <section className="page-section">
      <div className="eyebrow">MUA SẮM THEO SỰ KIỆN</div>
      <h1 className="page-title">Ưu đãi đang diễn ra</h1>
      {events.isPending && <div className="state-card">Đang tải sự kiện...</div>}
      {events.isError && <div className="notice error">{events.error.message}</div>}
      {events.isSuccess && events.data.length === 0 && <div className="state-card">Hiện chưa có sự kiện khuyến mãi nào.</div>}
      {events.data?.map((event) => <EventCard key={event.id} event={event} />)}
    </section>
  );
}

function EventOptions({ options }: { options: PromotionEventOptions }) {
  return (
    <>
      <label>Cửa hàng tham gia (có thể chọn nhiều)
        <select name="shopIds" multiple size={Math.min(6, Math.max(3, options.shops.length))}>
          {options.shops.map((shop) => <option key={shop.id} value={shop.id}>{shop.name}</option>)}
        </select>
      </label>
      <label>Sản phẩm tham gia (có thể chọn nhiều)
        <select name="productIds" multiple size={Math.min(8, Math.max(3, options.products.length))}>
          {options.products.map((product) => (
            <option key={product.id} value={product.id}>{product.name} · {product.shop.name}</option>
          ))}
        </select>
      </label>
      <label>Voucher gắn với sự kiện (bắt buộc, có thể chọn nhiều)
        <select name="voucherIds" multiple size={Math.min(6, Math.max(3, options.vouchers.length))}>
          {options.vouchers.map((voucher) => (
            <option key={voucher.id} value={voucher.id}>{voucher.code} · {voucher.name}</option>
          ))}
        </select>
      </label>
    </>
  );
}

export function PromotionAdminPage({ profile }: { profile?: UserProfile }) {
  const queryClient = useQueryClient();
  const enabled = Boolean(profile?.isPlatformAdmin);
  const options = useQuery({
    queryKey: ['promotion-event-options'],
    queryFn: api.promotionEventOptions,
    enabled
  });
  const events = useQuery({
    queryKey: ['admin-promotion-events'],
    queryFn: api.adminPromotionEvents,
    enabled
  });
  const create = useMutation({
    mutationFn: (input: CreatePromotionEventInput) => api.createPromotionEvent(input),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-promotion-events'] }),
        queryClient.invalidateQueries({ queryKey: ['promotion-events'] })
      ]);
    }
  });

  if (!enabled) return <div className="notice error page-state">Chỉ quản trị viên nền tảng được truy cập.</div>;
  return (
    <section className="page-section">
      <div className="eyebrow">QUẢN TRỊ SÀN</div>
      <h1 className="page-title">Sự kiện khuyến mãi</h1>
      <section className="catalog-section">
        <h2>Tạo sự kiện theo thời gian</h2>
        <form className="seller-form" onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          create.mutate(promotionInput(event.currentTarget));
        }}>
          <label>Tên sự kiện<input name="name" required minLength={2} maxLength={160} placeholder="Sale 12.12" /></label>
          <label>Mô tả<textarea name="description" rows={3} maxLength={5000} /></label>
          <div className="seller-form-grid">
            <label>Bắt đầu<input name="startsAt" type="datetime-local" required /></label>
            <label>Kết thúc<input name="endsAt" type="datetime-local" required /></label>
          </div>
          {options.data && <EventOptions options={options.data} />}
          {!options.data && options.isPending && <div className="state-card">Đang tải lựa chọn...</div>}
          {options.isError && <div className="notice error">{options.error.message}</div>}
          <p>Chọn ít nhất một cửa hàng hoặc sản phẩm. Sản phẩm được kiểm tra lại khi lưu để đảm bảo đang bán và thuộc cửa hàng đã duyệt.</p>
          {create.error && <div className="notice error">{create.error.message}</div>}
          {create.isSuccess && <div className="notice success">Đã tạo sự kiện.</div>}
          <button className="button button-primary" disabled={create.isPending || !options.data}>
            {create.isPending ? 'Đang tạo...' : 'Tạo sự kiện'}
          </button>
        </form>
      </section>
      <section className="catalog-section">
        <h2>Sự kiện đã tạo</h2>
        {events.isError && <div className="notice error">{events.error.message}</div>}
        {events.data?.map((event) => (
          <div className="summary-item" key={event.id}>
            <span>{event.name}<small>
              {new Date(event.startsAt).toLocaleString('vi-VN')} – {new Date(event.endsAt).toLocaleString('vi-VN')}
              {' · '}{event._count.shops} cửa hàng · {event._count.products} sản phẩm · {event._count.vouchers} voucher
            </small></span>
            <strong>{new Date(event.startsAt) <= new Date() && new Date(event.endsAt) > new Date() ? 'Đang diễn ra' : 'Đã lên lịch / kết thúc'}</strong>
          </div>
        ))}
      </section>
    </section>
  );
}
