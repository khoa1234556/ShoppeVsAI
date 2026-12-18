import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import { api, CartLine, CheckoutAddress, CheckoutQuote, CustomerAddress, Order, UserProfile } from './api';

const formatVnd = (amount: number) => `${new Intl.NumberFormat('vi-VN').format(amount)}₫`;

interface CartPageProps {
  items: CartLine[];
  onRemove: (variantId: string) => void;
  onQuantityChange: (variantId: string, quantity: number) => void;
}

export function CartPage({ items, onRemove, onQuantityChange }: CartPageProps) {
  const grouped = new Map<string, CartLine[]>();
  for (const item of items) {
    const shopItems = grouped.get(item.shopId) ?? [];
    shopItems.push(item);
    grouped.set(item.shopId, shopItems);
  }
  const subtotal = items.reduce((sum, item) => sum + item.unitPriceVnd * item.quantity, 0);

  return (
    <section className="page-section">
      <div className="eyebrow">GIỎ HÀNG CỦA BẠN</div>
      <h1 className="page-title">Kiểm tra lựa chọn</h1>
      {items.length === 0 ? (
        <div className="state-card">
          Giỏ hàng đang trống. <Link className="inline-link" to="/">Khám phá sản phẩm</Link>
        </div>
      ) : (
        <div className="cart-layout">
          <div className="cart-shops">
            {[...grouped.entries()].map(([shopId, shopItems]) => (
              <section className="cart-shop" key={shopId}>
                <h2>{shopItems[0].shopName}</h2>
                {shopItems.map((item) => (
                  <div className="cart-line" key={item.variantId}>
                    <div className="cart-line-main">
                      <Link to={`/products/${item.productId}`}><strong>{item.productName}</strong></Link>
                      <span>{item.variantName} · SKU {item.sku}</span>
                      <span>{formatVnd(item.unitPriceVnd)} mỗi sản phẩm</span>
                    </div>
                    <div className="cart-line-actions">
                      <input
                        aria-label={`Số lượng ${item.productName}`}
                        type="number"
                        min={1}
                        max={item.stockQuantity}
                        value={item.quantity}
                        onChange={(event) => onQuantityChange(item.variantId, Math.max(1, Math.min(item.stockQuantity, Number(event.target.value) || 1)))}
                      />
                      <button className="text-button" onClick={() => onRemove(item.variantId)}>Xóa</button>
                    </div>
                  </div>
                ))}
              </section>
            ))}
          </div>
          <aside className="cart-summary">
            <h2>Tạm tính</h2>
            <div className="summary-row"><span>{items.length} loại sản phẩm</span><strong>{formatVnd(subtotal)}</strong></div>
            <p>Phí giao hàng sẽ được tính theo từng cửa hàng ở bước thanh toán.</p>
            <Link className="button button-primary full-width button-link" to="/checkout">Tiếp tục thanh toán</Link>
          </aside>
        </div>
      )}
    </section>
  );
}

const checkoutSchema = z.object({
  recipientName: z.string().min(2, 'Nhập tên người nhận.').max(120),
  recipientPhone: z.string().regex(/^(0\d{9}|\+84\d{9})$/, 'Nhập số điện thoại 10 số hoặc bắt đầu bằng +84.'),
  addressLine: z.string().min(5, 'Nhập địa chỉ cụ thể.').max(300),
  province: z.string().min(2, 'Nhập tỉnh hoặc thành phố.').max(120)
});

type CheckoutValues = z.infer<typeof checkoutSchema>;

interface CheckoutPageProps {
  items: CartLine[];
  profile?: UserProfile;
  onRemove: (variantId: string) => void;
  onQuantityChange: (variantId: string, quantity: number) => void;
  clearCart: () => void;
}

export function CheckoutPage({ items, profile, onRemove, onQuantityChange, clearCart }: CheckoutPageProps) {
  const navigate = useNavigate();
  const idempotencyKey = useRef(crypto.randomUUID());
  const [quote, setQuote] = useState<CheckoutQuote>();
  const [acceptedPriceChange, setAcceptedPriceChange] = useState(false);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [voucherCode, setVoucherCode] = useState('');
  const trackingCode = sessionStorage.getItem('affiliate-tracking-code') ?? undefined;
  const addresses = useQuery({
    queryKey: ['addresses'],
    queryFn: api.addresses,
    enabled: Boolean(profile)
  });
  const form = useForm<CheckoutValues>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: { recipientName: profile?.fullName ?? '', recipientPhone: '', addressLine: '', province: '' }
  });

  useEffect(() => {
    if (!selectedAddressId && addresses.data?.length) {
      const preferred = addresses.data.find((address) => address.isDefault) ?? addresses.data[0];
      setSelectedAddressId(preferred.id);
      form.reset({
        recipientName: preferred.recipientName,
        recipientPhone: preferred.recipientPhone,
        addressLine: preferred.addressLine,
        province: preferred.province
      });
    }
  }, [addresses.data, form, selectedAddressId]);

  useEffect(() => {
    setQuote(undefined);
    setAcceptedPriceChange(false);
  }, [items]);

  const requestQuote = useMutation({
    mutationFn: (address: CheckoutAddress) => api.quote({
      ...address,
      lines: items.map((item) => ({
        variantId: item.variantId,
        quantity: item.quantity,
        expectedUnitPriceVnd: item.unitPriceVnd
      })),
      voucherCode: voucherCode.trim() || undefined,
      trackingCode
    }),
    onSuccess: (nextQuote) => {
      setQuote(nextQuote);
      setAcceptedPriceChange(!nextQuote.priceChanged);
    }
  });

  const placeOrder = useMutation({
    mutationFn: (data: CheckoutAddress & { lines: { variantId: string; quantity: number; expectedUnitPriceVnd: number }[]; voucherCode?: string; trackingCode?: string }) =>
      api.placeOrder(data, idempotencyKey.current),
    onSuccess: (order) => {
      sessionStorage.removeItem('affiliate-tracking-code');
      clearCart();
      void navigate(`/orders/${order.id}`);
    }
  });

  const submitQuote = form.handleSubmit((address) => requestQuote.mutate(address));
  const applyAvailableStock = () => {
    for (const item of items) {
      const current = quote?.items.find((quoted) => quoted.variantId === item.variantId);
      if (current && current.availableQuantity === 0) onRemove(item.variantId);
      else if (current && current.availableQuantity < item.quantity) {
        onQuantityChange(item.variantId, current.availableQuantity);
      }
    }
  };
  const submitOrder = () => {
    if (!quote || !quote.canPlaceOrder || !acceptedPriceChange) return;
    placeOrder.mutate({
      recipientName: quote.recipientName,
      recipientPhone: quote.recipientPhone,
      addressLine: quote.addressLine,
      province: quote.province,
      lines: quote.items.map((item) => ({
        variantId: item.variantId,
        quantity: item.quantity,
        expectedUnitPriceVnd: item.unitPriceVnd
      })),
      voucherCode: quote.voucher?.code,
      trackingCode
    });
  };

  if (items.length === 0) {
    return <div className="state-card page-state">Giỏ hàng trống. <Link className="inline-link" to="/">Quay lại mua sắm</Link></div>;
  }
  if (!profile) {
    return (
      <section className="page-section">
        <div className="eyebrow">THANH TOÁN</div>
        <h1 className="page-title">Đăng nhập để đặt hàng</h1>
        <div className="state-card">Giỏ hàng của bạn vẫn được giữ khi đăng nhập trong phiên này. <Link className="inline-link" to="/login">Đăng nhập</Link></div>
      </section>
    );
  }

  return (
    <section className="page-section">
      <div className="eyebrow">COD · KIỂM TRA LẠI TRƯỚC KHI ĐẶT</div>
      <h1 className="page-title">Địa chỉ nhận hàng</h1>
      <div className="checkout-layout">
        <form className="checkout-card" onSubmit={(event) => { event.preventDefault(); void submitQuote(); }}>
          <div className="saved-address-picker">
            <label>Chọn địa chỉ đã lưu
              <select
                value={selectedAddressId}
                onChange={(event) => {
                  const address = addresses.data?.find((item) => item.id === event.target.value);
                  setSelectedAddressId(address?.id ?? '');
                  if (address) {
                    form.setValue('recipientName', address.recipientName);
                    form.setValue('recipientPhone', address.recipientPhone);
                    form.setValue('addressLine', address.addressLine);
                    form.setValue('province', address.province);
                  }
                }}
              >
                <option value="">Nhập địa chỉ mới</option>
                {addresses.data?.map((address) => (
                  <option key={address.id} value={address.id}>
                    {address.label}{address.isDefault ? ' · Mặc định' : ''} — {address.addressLine}, {address.province}
                  </option>
                ))}
              </select>
            </label>
            <Link className="inline-link" to="/addresses">Quản lý sổ địa chỉ</Link>
            {addresses.isError && <div className="notice error">Không tải được địa chỉ: {addresses.error.message}</div>}
          </div>
          <label>Người nhận<input {...form.register('recipientName')} autoComplete="name" /></label>
          {form.formState.errors.recipientName && <span className="field-error">{form.formState.errors.recipientName.message}</span>}
          <label>Số điện thoại<input {...form.register('recipientPhone')} autoComplete="tel" placeholder="0901234567" /></label>
          {form.formState.errors.recipientPhone && <span className="field-error">{form.formState.errors.recipientPhone.message}</span>}
          <label>Địa chỉ cụ thể<input {...form.register('addressLine')} autoComplete="street-address" placeholder="Số nhà, đường, phường/xã, quận/huyện" /></label>
          {form.formState.errors.addressLine && <span className="field-error">{form.formState.errors.addressLine.message}</span>}
          <label>Tỉnh / thành phố<input {...form.register('province')} autoComplete="address-level1" /></label>
          {form.formState.errors.province && <span className="field-error">{form.formState.errors.province.message}</span>}
          <label>Mã voucher (không bắt buộc)
            <input value={voucherCode} onChange={(event) => setVoucherCode(event.target.value.toUpperCase())} maxLength={80} />
          </label>
          <button className="button button-quiet" disabled={requestQuote.isPending}>
            {requestQuote.isPending ? 'Đang kiểm tra...' : 'Kiểm tra giá và tồn kho'}
          </button>
          {requestQuote.error && <div className="notice error">{requestQuote.error.message}</div>}
        </form>
        <aside className="cart-summary">
          <h2>Đơn hàng</h2>
          {items.map((item) => (
            <div className="summary-item" key={item.variantId}>
              <span>{item.productName} × {item.quantity}<small>{item.shopName}</small></span>
              <strong>{formatVnd(item.unitPriceVnd * item.quantity)}</strong>
            </div>
          ))}
          {quote && (
            <>
              <div className="summary-row"><span>Tiền hàng</span><strong>{formatVnd(quote.subtotalVnd)}</strong></div>
              <div className="summary-row"><span>Phí giao hàng</span><strong>{formatVnd(quote.shippingFeeVnd)}</strong></div>
              {quote.discountVnd > 0 && <div className="summary-row"><span>Voucher {quote.voucher?.code}</span><strong>-{formatVnd(quote.discountVnd)}</strong></div>}
              <div className="summary-total"><span>Tổng COD</span><strong>{formatVnd(quote.totalVnd)}</strong></div>
              <p>{quote.shippingNote}</p>
              {quote.priceChanged && (
                <div className="notice warning">
                  Giá đã thay đổi từ lúc thêm vào giỏ. Hãy xem giá cập nhật bên dưới và xác nhận trước khi đặt.
                  {!acceptedPriceChange && <button className="text-button" onClick={() => setAcceptedPriceChange(true)}>Chấp nhận giá mới</button>}
                </div>
              )}
              {!quote.canPlaceOrder && (
                <div className="notice error">
                  Số lượng tồn kho thay đổi. Cập nhật giỏ theo số lượng còn để báo giá lại.
                  <button className="text-button" onClick={applyAvailableStock}>Cập nhật giỏ hàng</button>
                </div>
              )}
              <button
                className="button button-primary full-width"
                disabled={!quote.canPlaceOrder || !acceptedPriceChange || placeOrder.isPending}
                onClick={submitOrder}
              >
                {placeOrder.isPending ? 'Đang đặt hàng...' : 'Đặt hàng và thanh toán COD'}
              </button>
              {placeOrder.error && <div className="notice error">{placeOrder.error.message}</div>}
            </>
          )}
          {!quote && <p>Phí giao tiêu chuẩn demo được tính theo từng cửa hàng sau khi kiểm tra tồn kho.</p>}
        </aside>
      </div>
    </section>
  );
}

export function OrderPage() {
  const { orderId } = useParams();
  const orderQuery = useQuery({
    queryKey: ['order', orderId],
    queryFn: () => api.order(orderId ?? ''),
    enabled: Boolean(orderId)
  });

  if (orderQuery.isPending) return <div className="state-card page-state">Đang tải đơn hàng...</div>;
  if (orderQuery.isError) return <div className="notice error page-state">{orderQuery.error.message}</div>;
  const order: Order = orderQuery.data;

  return (
    <section className="page-section">
      <div className="eyebrow">ĐẶT HÀNG THÀNH CÔNG</div>
      <h1 className="page-title">Đơn hàng #{order.id}</h1>
      <div className="order-overview">
        <div><span>Trạng thái</span><strong>{order.status} · COD chưa thu</strong></div>
        {Boolean(order.discountVnd) && <div><span>Voucher {order.voucherCode}</span><strong>-{formatVnd(order.discountVnd ?? 0)}</strong></div>}
        <div><span>Tổng thanh toán khi nhận</span><strong>{formatVnd(order.totalVnd)}</strong></div>
        <div><span>Người nhận</span><strong>{order.recipientName} · {order.recipientPhone}</strong></div>
        <div><span>Địa chỉ</span><strong>{order.addressLine}, {order.province}</strong></div>
      </div>
      {order.shopOrders.map((shopOrder) => (
        <section className="cart-shop" key={shopOrder.id}>
          <h2>{shopOrder.shop.name} <span className="status-pill">{shopOrder.status}</span></h2>
          {shopOrder.shipment && (
            <div className="shipment-details">
              <span>Vận chuyển: {shopOrder.shipment.carrier}</span>
              <span>Mã vận đơn: {shopOrder.shipment.trackingNumber}</span>
              <span>{shopOrder.shipment.status}</span>
            </div>
          )}
          {shopOrder.items.map((item) => (
            <div className="cart-line" key={`${shopOrder.id}-${item.sku}`}>
              <div className="cart-line-main"><strong>{item.productName}</strong><span>{item.variantName} · {item.sku} · SL {item.quantity}</span></div>
              <strong>{formatVnd(item.lineTotalVnd)}</strong>
            </div>
          ))}
          <div className="summary-row"><span>Phí giao hàng cửa hàng</span><strong>{formatVnd(shopOrder.shippingFeeVnd)}</strong></div>
          <ReturnRequestCard orderId={order.id} shopOrder={shopOrder} />
        </section>
      ))}
      <Link className="button button-quiet button-link" to="/">Tiếp tục mua sắm</Link>
    </section>
  );
}

function ReturnRequestCard({
  orderId,
  shopOrder
}: {
  orderId: string;
  shopOrder: Order['shopOrders'][number];
}) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const request = useMutation({
    mutationFn: () => api.createReturnRequest(orderId, shopOrder.id, reason.trim()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['order', orderId] })
  });

  if (shopOrder.returnRequest) {
    return (
      <div className="return-details">
        <strong>Yêu cầu hoàn hàng · {shopOrder.returnRequest.status}</strong>
        <span>Lý do: {shopOrder.returnRequest.reason}</span>
        {shopOrder.returnRequest.resolutionNote && <span>Phản hồi: {shopOrder.returnRequest.resolutionNote}</span>}
      </div>
    );
  }
  if (shopOrder.status !== 'DELIVERED') return null;

  return (
    <form
      className="return-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (reason.trim().length >= 5) request.mutate();
      }}
    >
      <label htmlFor={`return-reason-${shopOrder.id}`}>Yêu cầu hoàn hàng</label>
      <textarea
        id={`return-reason-${shopOrder.id}`}
        value={reason}
        maxLength={1000}
        minLength={5}
        required
        onChange={(event) => setReason(event.target.value)}
        placeholder="Mô tả lý do cần hoàn hàng"
      />
      <button className="button button-quiet" disabled={request.isPending || reason.trim().length < 5}>
        {request.isPending ? 'Đang gửi...' : 'Gửi yêu cầu'}
      </button>
      {request.error && <div className="notice error">{request.error.message}</div>}
    </form>
  );
}

export function MyOrdersPage() {
  const orders = useQuery({
    queryKey: ['my-orders'],
    queryFn: api.myOrders,
    refetchInterval: 10000
  });
  return (
    <section className="page-section">
      <div className="eyebrow">THEO DÕI ĐƠN HÀNG</div>
      <h1 className="page-title">Đơn mua của tôi</h1>
      {orders.isPending && <div className="state-card">Đang tải đơn hàng...</div>}
      {orders.isError && <div className="notice error">{orders.error.message}</div>}
      {orders.isSuccess && orders.data.length === 0 && (
        <div className="state-card">Bạn chưa có đơn hàng nào. <Link className="inline-link" to="/">Khám phá sản phẩm</Link></div>
      )}
      <div className="my-orders-list">
        {orders.data?.map((order) => (
          <article className="my-order-card" key={order.id}>
            <div className="my-order-header">
              <div><strong>Đơn #{order.id}</strong><span>{new Date(order.createdAt).toLocaleString('vi-VN')}</span></div>
              <strong>{formatVnd(order.totalVnd)}</strong>
            </div>
            {order.shopOrders.map((shopOrder) => (
              <div className="my-order-shop" key={shopOrder.id}>
                <div className="my-order-shop-heading">
                  <strong>{shopOrder.shop.name}</strong>
                  <span className="status-pill">{orderStatusLabel(shopOrder.status)}</span>
                </div>
                {shopOrder.items.map((item) => (
                  <div className="my-order-item" key={`${shopOrder.id}-${item.sku}`}>
                    <span>{item.productName} · {item.variantName} × {item.quantity}</span>
                    <strong>{formatVnd(item.lineTotalVnd)}</strong>
                  </div>
                ))}
                {shopOrder.shipment && (
                  <div className="shipment-details">
                    <span>{shopOrder.shipment.carrier} · Mã vận đơn: {shopOrder.shipment.trackingNumber}</span>
                    <span>{orderStatusLabel(shopOrder.shipment.status)}</span>
                  </div>
                )}
              </div>
            ))}
            <Link className="inline-link" to={`/orders/${order.id}`}>Xem chi tiết đơn hàng</Link>
          </article>
        ))}
      </div>
    </section>
  );
}

const orderStatusLabel = (status: string) => ({
  PLACED: 'Đã đặt hàng',
  CONFIRMED: 'Shop đã xác nhận',
  PACKED: 'Đã đóng gói',
  SHIPPED: 'Đang giao hàng',
  IN_TRANSIT: 'Đang vận chuyển',
  DELIVERED: 'Đã giao hàng',
  CANCELLED: 'Đã hủy'
}[status] ?? status);

const addressSchema = z.object({
  label: z.string().min(2, 'Tên gợi nhớ tối thiểu 2 ký tự.').max(80),
  recipientName: z.string().min(2, 'Nhập tên người nhận.').max(120),
  recipientPhone: z.string().regex(/^(0\d{9}|\+84\d{9})$/, 'Nhập số điện thoại hợp lệ.'),
  addressLine: z.string().min(5, 'Nhập địa chỉ cụ thể.').max(300),
  province: z.string().min(2, 'Nhập tỉnh hoặc thành phố.').max(120),
  isDefault: z.boolean()
});

type AddressFormValues = z.infer<typeof addressSchema>;

export function AddressBookPage({ embedded = false }: { embedded?: boolean }) {
  const queryClient = useQueryClient();
  const [editingAddress, setEditingAddress] = useState<CustomerAddress>();
  const addresses = useQuery({ queryKey: ['addresses'], queryFn: api.addresses });
  const form = useForm<AddressFormValues>({
    resolver: zodResolver(addressSchema),
    defaultValues: { label: '', recipientName: '', recipientPhone: '', addressLine: '', province: '', isDefault: false }
  });
  const resetForm = () => {
    setEditingAddress(undefined);
    form.reset({ label: '', recipientName: '', recipientPhone: '', addressLine: '', province: '', isDefault: false });
  };
  const save = useMutation({
    mutationFn: (values: AddressFormValues) => editingAddress
      ? api.updateAddress(editingAddress.id, values)
      : api.createAddress(values),
    onSuccess: async () => {
      resetForm();
      await queryClient.invalidateQueries({ queryKey: ['addresses'] });
    }
  });
  const remove = useMutation({
    mutationFn: (addressId: string) => api.removeAddress(addressId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['addresses'] })
  });

  const edit = (address: CustomerAddress) => {
    setEditingAddress(address);
    form.reset({
      label: address.label,
      recipientName: address.recipientName,
      recipientPhone: address.recipientPhone,
      addressLine: address.addressLine,
      province: address.province,
      isDefault: address.isDefault
    });
  };

  return (
    <section className={embedded ? 'address-book-embedded' : 'page-section'}>
      {!embedded && <div className="eyebrow">THÔNG TIN GIAO HÀNG</div>}
      <h2 className={embedded ? 'settings-subtitle' : 'page-title'}>Sổ địa chỉ</h2>
      <div className="address-book-layout">
        <form className="seller-form address-form" onSubmit={form.handleSubmit((values) => save.mutate(values))}>
          <h2>{editingAddress ? 'Sửa địa chỉ' : 'Thêm địa chỉ mới'}</h2>
          <label>Tên gợi nhớ<input {...form.register('label')} placeholder="Nhà riêng, Công ty..." /></label>
          {form.formState.errors.label && <span className="field-error">{form.formState.errors.label.message}</span>}
          <label>Người nhận<input {...form.register('recipientName')} autoComplete="name" /></label>
          {form.formState.errors.recipientName && <span className="field-error">{form.formState.errors.recipientName.message}</span>}
          <label>Số điện thoại<input {...form.register('recipientPhone')} autoComplete="tel" /></label>
          {form.formState.errors.recipientPhone && <span className="field-error">{form.formState.errors.recipientPhone.message}</span>}
          <label>Địa chỉ cụ thể<input {...form.register('addressLine')} autoComplete="street-address" /></label>
          {form.formState.errors.addressLine && <span className="field-error">{form.formState.errors.addressLine.message}</span>}
          <label>Tỉnh / thành phố<input {...form.register('province')} autoComplete="address-level1" /></label>
          {form.formState.errors.province && <span className="field-error">{form.formState.errors.province.message}</span>}
          <label className="checkbox-label"><input type="checkbox" {...form.register('isDefault')} /> Đặt làm địa chỉ mặc định</label>
          {save.error && <div className="notice error">{save.error.message}</div>}
          <div className="address-form-actions">
            <button className="button button-primary" disabled={save.isPending}>
              {save.isPending ? 'Đang lưu...' : editingAddress ? 'Cập nhật địa chỉ' : 'Lưu địa chỉ'}
            </button>
            {editingAddress && <button className="button button-quiet" type="button" onClick={resetForm}>Hủy sửa</button>}
          </div>
        </form>
        <div className="address-list">
          {addresses.isPending && <div className="state-card">Đang tải địa chỉ...</div>}
          {addresses.isError && <div className="notice error">{addresses.error.message}</div>}
          {addresses.data?.length === 0 && <div className="state-card">Chưa lưu địa chỉ giao hàng nào.</div>}
          {addresses.data?.map((address) => (
            <article className="address-card" key={address.id}>
              <div className="address-card-heading">
                <strong>{address.label}</strong>
                {address.isDefault && <span className="status-pill">Mặc định</span>}
              </div>
              <span>{address.recipientName} · {address.recipientPhone}</span>
              <span>{address.addressLine}, {address.province}</span>
              <div className="address-form-actions">
                <button className="button button-quiet" onClick={() => edit(address)}>Sửa</button>
                <button
                  className="button button-quiet"
                  disabled={remove.isPending}
                  onClick={() => {
                    if (window.confirm(`Xóa địa chỉ "${address.label}"?`)) remove.mutate(address.id);
                  }}
                >
                  Xóa
                </button>
              </div>
              {remove.error && <div className="notice error">{remove.error.message}</div>}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
