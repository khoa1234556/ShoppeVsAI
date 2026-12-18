import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import { api, CreateProductInput, ProductMedia, ShopInventoryProduct, ShopOrderRow, UserProfile } from './api';

const formatVnd = (amount: number) => `${new Intl.NumberFormat('vi-VN').format(amount)}₫`;

const productSchema = z.object({
  name: z.string().min(2, 'Tên sản phẩm tối thiểu 2 ký tự.').max(191),
  description: z.string().min(5, 'Mô tả tối thiểu 5 ký tự.').max(5000),
  brand: z.string().max(120),
  categoryId: z.string(),
  sku: z.string().regex(/^[A-Za-z0-9._-]{2,80}$/, 'SKU chỉ gồm chữ, số, dấu chấm, gạch ngang hoặc gạch dưới.'),
  variantName: z.string().max(120),
  priceVnd: z.number().int().min(1).max(1000000000),
  stockQuantity: z.number().int().min(0).max(1000000)
}).transform((values) => ({
  ...values,
  brand: values.brand || undefined,
  categoryId: values.categoryId || undefined,
  variantName: values.variantName || undefined
}));

type ProductFormInput = z.input<typeof productSchema>;
type ProductValues = z.output<typeof productSchema>;

export function SellerProductPage({ profile }: { profile?: UserProfile }) {
  const { shopId, productId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const categories = useQuery({ queryKey: ['categories'], queryFn: api.categories });
  const inventory = useQuery({
    queryKey: ['shop-products', shopId],
    queryFn: () => api.shopProducts(shopId ?? ''),
    enabled: Boolean(productId && shopId)
  });
  const product = inventory.data?.find((item) => item.id === productId);
  const [media, setMedia] = useState<ProductMedia[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const form = useForm<ProductFormInput, unknown, ProductValues>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      name: '',
      description: '',
      brand: '',
      categoryId: '',
      sku: '',
      variantName: 'Mặc định',
      priceVnd: 100000,
      stockQuantity: 10
    }
  });
  useEffect(() => {
    if (!product) return;
    const variant = product.variants[0];
    form.reset({
      name: product.name,
      description: product.description,
      brand: product.brand ?? '',
      categoryId: product.categoryId ?? '',
      sku: variant?.sku ?? '',
      variantName: variant?.name ?? 'Mặc định',
      priceVnd: variant?.priceVnd ?? 100000,
      stockQuantity: variant?.stockQuantity ?? 0
    });
    setMedia(product.media ?? []);
  }, [product, form]);

  const saveProduct = useMutation({
    mutationFn: async (input: CreateProductInput) => {
      const uploaded = files.length ? await api.uploadProductMedia(shopId ?? '', files) : [];
      const payload = {
        ...input,
        mediaUrls: [...media.map((item) => item.url), ...uploaded.map((item) => item.url)]
      };
      return productId
        ? api.updateProduct(shopId ?? '', productId, payload)
        : api.createProduct(shopId ?? '', payload);
    },
    onSuccess: async (product) => {
      await queryClient.invalidateQueries({ queryKey: ['shop-products', shopId] });
      await navigate(productId ? `/shops/${shopId}/products` : `/products/${product.id}`);
    }
  });

  if (!profile || !shopId || profile.activeWorkspace.id !== shopId || profile.activeWorkspace.role !== 'OWNER') {
    return <div className="notice error page-state">Chuyển sang không gian của cửa hàng sở hữu sản phẩm để tiếp tục.</div>;
  }
  if (productId && inventory.isPending) return <div className="state-card page-state">Đang tải sản phẩm...</div>;
  if (productId && inventory.isError) return <div className="notice error page-state">{inventory.error.message}</div>;
  if (productId && !product) return <div className="notice error page-state">Không tìm thấy sản phẩm trong cửa hàng.</div>;

  return (
    <section className="page-section">
      <div className="eyebrow">{profile.workspaces.find((space) => space.id === shopId)?.name}</div>
      <h1 className="page-title">{productId ? 'Sửa thông tin sản phẩm' : 'Đăng sản phẩm mới'}</h1>
      <form className="seller-form" onSubmit={form.handleSubmit((values) => saveProduct.mutate(values))}>
        <label>Tên sản phẩm<input {...form.register('name')} /></label>
        {form.formState.errors.name && <span className="field-error">{form.formState.errors.name.message}</span>}
        <label>Mô tả<textarea rows={4} {...form.register('description')} /></label>
        {form.formState.errors.description && <span className="field-error">{form.formState.errors.description.message}</span>}
        <div className="seller-form-grid">
          <label>Thương hiệu<input {...form.register('brand')} /></label>
          <label>Danh mục
            <select {...form.register('categoryId')} disabled={categories.isPending}>
              <option value="">Chọn danh mục</option>
              {categories.data?.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </label>
          <label>SKU<input {...form.register('sku')} /></label>
          <label>Tên phân loại<input {...form.register('variantName')} /></label>
          <label>Giá bán (VND)<input type="number" min={1} {...form.register('priceVnd', { valueAsNumber: true })} /></label>
          <label>Tồn kho ban đầu<input type="number" min={0} {...form.register('stockQuantity', { valueAsNumber: true })} /></label>
        </div>
        <label>Ảnh và video sản phẩm
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
            multiple
            onChange={(event) => {
              const nextFiles = Array.from(event.target.files ?? []);
              setFiles((current) => [...current, ...nextFiles].slice(0, Math.max(0, 8 - media.length)));
              event.target.value = '';
            }}
          />
        </label>
        <span className="media-help">Tối đa 8 tệp, mỗi tệp 20 MB. Hỗ trợ JPEG, PNG, WebP, GIF, MP4 và WebM.</span>
        {(media.length > 0 || files.length > 0) && (
          <div className="media-preview-list">
            {media.map((item, index) => (
              <div className="media-preview" key={item.id ?? item.url}>
                {item.type === 'VIDEO'
                  ? <video src={api.mediaUrl(item.url)} controls />
                  : <img src={api.mediaUrl(item.url)} alt={`Media sản phẩm ${index + 1}`} />}
                <button className="text-button" type="button" onClick={() => setMedia((current) => current.filter((entry) => entry.url !== item.url))}>Bỏ tệp</button>
              </div>
            ))}
            {files.map((file, index) => (
              <div className="media-preview" key={`${file.name}-${file.lastModified}-${index}`}>
                <span>{file.type.startsWith('video/') ? 'Video' : 'Ảnh'}: {file.name}</span>
                <button className="text-button" type="button" onClick={() => setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))}>Bỏ tệp</button>
              </div>
            ))}
          </div>
        )}
        {form.formState.errors.sku && <span className="field-error">{form.formState.errors.sku.message}</span>}
        {form.formState.errors.priceVnd && <span className="field-error">{form.formState.errors.priceVnd.message}</span>}
        {form.formState.errors.stockQuantity && <span className="field-error">{form.formState.errors.stockQuantity.message}</span>}
        {categories.isError && <div className="notice error">Không tải được danh mục: {categories.error.message}</div>}
        {saveProduct.error && <div className="notice error">{saveProduct.error.message}</div>}
        <button className="button button-primary" disabled={saveProduct.isPending || categories.isError || media.length + files.length > 8}>
          {saveProduct.isPending ? 'Đang lưu sản phẩm...' : productId ? 'Lưu thay đổi' : 'Đăng sản phẩm'}
        </button>
      </form>
    </section>
  );
}

export function ShopProductsPage({ profile }: { profile?: UserProfile }) {
  const { shopId } = useParams();
  const products = useQuery({
    queryKey: ['shop-products', shopId],
    queryFn: () => api.shopProducts(shopId ?? ''),
    enabled: Boolean(profile && shopId && profile.activeWorkspace.id === shopId)
  });

  if (!profile || !shopId || profile.activeWorkspace.id !== shopId || profile.activeWorkspace.role !== 'OWNER') {
    return <div className="notice error page-state">Chuyển sang workspace chủ cửa hàng để quản lý tồn kho.</div>;
  }

  return (
    <section className="page-section">
      <div className="eyebrow">KHO HÀNG · {profile.workspaces.find((space) => space.id === shopId)?.name}</div>
      <h1 className="page-title">Sản phẩm và tồn kho</h1>
      {products.isPending && <div className="state-card">Đang tải kho hàng...</div>}
      {products.isError && <div className="notice error">{products.error.message}</div>}
      {products.data?.length === 0 && <div className="state-card">Cửa hàng chưa có sản phẩm.</div>}
      <div className="inventory-list">
        {products.data?.map((product) => (
          <InventoryProduct key={product.id} product={product} shopId={shopId} />
        ))}
      </div>
    </section>
  );
}

function InventoryProduct({ product, shopId }: { product: ShopInventoryProduct; shopId: string }) {
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => api.removeProduct(shopId, product.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['shop-products', shopId] })
  });
  return (
    <article className="inventory-product">
      <div className="inventory-product-heading">
        <h2>{product.name} {product.status === 'HIDDEN' && <span className="status-pill">Đã ẩn</span>}</h2>
        <div className="address-form-actions">
          <Link className="button button-quiet button-link" to={`/shops/${shopId}/products/${product.id}/edit`}>Sửa</Link>
          <button
            className="button button-quiet"
            disabled={remove.isPending}
            onClick={() => {
              if (window.confirm(`Xóa sản phẩm "${product.name}" khỏi cửa hàng?`)) remove.mutate();
            }}
          >
            {remove.isPending ? 'Đang xóa...' : 'Xóa'}
          </button>
        </div>
      </div>
      {product.variants.map((variant) => (
        <StockControl
          key={variant.id}
          variant={variant}
          imageUrl={variant.imageUrl ?? product.media.find((item) => item.type === 'IMAGE')?.url ?? null}
          shopId={shopId}
        />
      ))}
      {remove.error && <div className="notice error">{remove.error.message}</div>}
    </article>
  );
}

function StockControl({ variant, imageUrl, shopId }: {
  variant: ShopInventoryProduct['variants'][number];
  imageUrl: string | null;
  shopId: string;
}) {
  const queryClient = useQueryClient();
  const [stockQuantity, setStockQuantity] = useState(variant.stockQuantity);
  const updateStock = useMutation({
    mutationFn: (quantity: number) => api.updateStock(shopId, variant.id, quantity),
    onSuccess: async (result) => {
      setStockQuantity(result.stockQuantity);
      await queryClient.invalidateQueries({ queryKey: ['shop-products', shopId] });
    }
  });

  useEffect(() => setStockQuantity(variant.stockQuantity), [variant.stockQuantity]);

  return (
    <div className="inventory-row">
      <div className="inventory-image">
        {imageUrl
          ? <img src={api.mediaUrl(imageUrl)} alt={variant.name} />
          : <span>Chưa có ảnh</span>}
      </div>
      <div className="inventory-info"><strong>{variant.name}</strong><span>SKU {variant.sku} · {formatVnd(variant.priceVnd)}</span></div>
      <label>Tồn kho
        <input
          type="number"
          min={0}
          max={1000000}
          value={stockQuantity}
          onChange={(event) => setStockQuantity(Math.max(0, Math.min(1000000, Number(event.target.value) || 0)))}
        />
      </label>
      <button
        className="button button-quiet"
        disabled={updateStock.isPending || stockQuantity === variant.stockQuantity}
        onClick={() => updateStock.mutate(stockQuantity)}
      >
        {updateStock.isPending ? 'Đang lưu...' : 'Cập nhật'}
      </button>
      {updateStock.error && <div className="notice error">{updateStock.error.message}</div>}
    </div>
  );
}

export function ShopOrdersPage({ profile }: { profile?: UserProfile }) {
  const { shopId } = useParams();
  const queryClient = useQueryClient();
  const orders = useQuery({
    queryKey: ['shop-orders', shopId],
    queryFn: () => api.shopOrders(shopId ?? ''),
    enabled: Boolean(profile && shopId && profile.activeWorkspace.id === shopId)
  });
  const confirm = useMutation({
    mutationFn: (orderId: string) => api.confirmShopOrder(shopId ?? '', orderId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['shop-orders', shopId] })
  });

  if (!profile || !shopId || profile.activeWorkspace.id !== shopId) {
    return <div className="notice error page-state">Chuyển sang workspace cửa hàng muốn quản lý đơn.</div>;
  }

  return (
    <section className="page-section">
      <div className="eyebrow">ĐƠN HÀNG CỬA HÀNG</div>
      <h1 className="page-title">Đơn cần xử lý</h1>
      {orders.isPending && <div className="state-card">Đang tải đơn hàng...</div>}
      {orders.isError && <div className="notice error">{orders.error.message}</div>}
      {orders.data?.length === 0 && <div className="state-card">Chưa có đơn hàng.</div>}
      {orders.data?.map((shopOrder) => (
        <ShopOrderCard
          key={shopOrder.id}
          order={shopOrder}
          shopId={shopId}
          role={profile.activeWorkspace.role}
          confirming={confirm.isPending && confirm.variables === shopOrder.id}
          onConfirm={() => confirm.mutate(shopOrder.id)}
        />
      ))}
      {confirm.error && <div className="notice error">{confirm.error.message}</div>}
      {profile.activeWorkspace.role === 'OWNER' && (
        <Link to={`/shops/${shopId}/products/new`} className="inline-link">Đăng thêm sản phẩm</Link>
      )}
    </section>
  );
}

function ShopOrderCard({ order, shopId, role, confirming, onConfirm }: {
  order: ShopOrderRow;
  shopId: string;
  role: string;
  confirming: boolean;
  onConfirm: () => void;
}) {
  const queryClient = useQueryClient();
  const [carrier, setCarrier] = useState('Đơn vị vận chuyển');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [courierEmail, setCourierEmail] = useState('');
  const refreshOrders = () => queryClient.invalidateQueries({ queryKey: ['shop-orders', shopId] });
  const pack = useMutation({
    mutationFn: () => api.packShopOrder(shopId, order.id),
    onSuccess: refreshOrders
  });
  const shipment = useMutation({
    mutationFn: () => api.createShipment(shopId, order.id, carrier, trackingNumber, courierEmail.trim()),
    onSuccess: refreshOrders
  });
  const deliver = useMutation({
    mutationFn: () => api.markShopOrderDelivered(shopId, order.id),
    onSuccess: refreshOrders
  });
  const resolveReturn = useMutation({
    mutationFn: (action: 'approve' | 'reject') => api.resolveReturnRequest(
      shopId,
      order.id,
      order.returnRequest?.id ?? '',
      action
    ),
    onSuccess: refreshOrders
  });
  const completeReturn = useMutation({
    mutationFn: () => api.completeReturnRequest(shopId, order.id, order.returnRequest?.id ?? ''),
    onSuccess: refreshOrders
  });
  const canFulfill = role === 'OWNER' || role === 'PACKER';
  const canResolveReturn = role === 'OWNER' || role === 'CONSULTANT';

  return (
    <article className="seller-order">
      <div className="seller-order-header">
        <div><strong>Đơn tổng #{order.order.id}</strong><span>{new Date(order.createdAt).toLocaleString('vi-VN')}</span></div>
        <span className="status-pill">{order.status}</span>
      </div>
      <div className="seller-customer">
        {order.order.recipientName} · {order.order.recipientPhone}<br />
        {order.order.addressLine}, {order.order.province} · COD
      </div>
      {order.items.map((item) => (
        <div className="cart-line" key={`${order.id}-${item.sku}`}>
          <div className="cart-line-main"><strong>{item.productName}</strong><span>{item.variantName} · {item.sku} · SL {item.quantity}</span></div>
          <strong>{formatVnd(item.lineTotalVnd)}</strong>
        </div>
      ))}
      <div className="summary-row">
        <span>Tiền hàng + phí giao</span>
        <strong>{formatVnd(order.subtotalVnd + order.shippingFeeVnd)}</strong>
      </div>
      {order.shipment && (
        <div className="shipment-details">
          <span>Vận chuyển: {order.shipment.carrier}</span>
          <span>Mã vận đơn: {order.shipment.trackingNumber}</span>
          <span>{order.shipment.status}</span>
        </div>
      )}
      {order.status === 'PLACED' && role === 'OWNER' && (
        <button className="button button-primary" disabled={confirming} onClick={onConfirm}>
          {confirming ? 'Đang xác nhận...' : 'Xác nhận đơn'}
        </button>
      )}
      {order.status === 'CONFIRMED' && canFulfill && (
        <button className="button button-primary" disabled={pack.isPending} onClick={() => pack.mutate()}>
          {pack.isPending ? 'Đang đóng gói...' : 'Đánh dấu đã đóng gói'}
        </button>
      )}
      {order.status === 'PACKED' && canFulfill && (
        <form
          className="shipment-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (carrier.trim().length >= 2 && trackingNumber.trim().length >= 2) shipment.mutate();
          }}
        >
          <label>Đơn vị vận chuyển<input value={carrier} maxLength={100} onChange={(event) => setCarrier(event.target.value)} required /></label>
          <label>Mã vận đơn<input value={trackingNumber} maxLength={120} onChange={(event) => setTrackingNumber(event.target.value)} required /></label>
          <label>Email nhân viên giao hàng (nếu đã có tài khoản)<input type="email" value={courierEmail} maxLength={191} onChange={(event) => setCourierEmail(event.target.value)} /></label>
          <button className="button button-primary" disabled={shipment.isPending || carrier.trim().length < 2 || trackingNumber.trim().length < 2}>
            {shipment.isPending ? 'Đang tạo...' : 'Tạo vận đơn'}
          </button>
        </form>
      )}
      {order.status === 'SHIPPED' && canFulfill && (
        <button className="button button-primary" disabled={deliver.isPending} onClick={() => deliver.mutate()}>
          {deliver.isPending ? 'Đang cập nhật...' : 'Xác nhận đã giao'}
        </button>
      )}
      {order.returnRequest && (
        <div className="return-details">
          <strong>Yêu cầu hoàn hàng · {order.returnRequest.status}</strong>
          <span>Lý do: {order.returnRequest.reason}</span>
          {order.returnRequest.resolutionNote && <span>Phản hồi: {order.returnRequest.resolutionNote}</span>}
          {canResolveReturn && order.returnRequest.status === 'REQUESTED' && (
            <div className="return-actions">
              <button className="button button-primary" disabled={resolveReturn.isPending} onClick={() => resolveReturn.mutate('approve')}>Duyệt hoàn</button>
              <button className="button button-quiet" disabled={resolveReturn.isPending} onClick={() => resolveReturn.mutate('reject')}>Từ chối</button>
            </div>
          )}
          {canResolveReturn && order.returnRequest.status === 'APPROVED' && (
            <button className="button button-primary" disabled={completeReturn.isPending} onClick={() => completeReturn.mutate()}>
              {completeReturn.isPending ? 'Đang xác nhận...' : 'Đã nhận hàng hoàn'}
            </button>
          )}
        </div>
      )}
      {pack.error && <div className="notice error">{pack.error.message}</div>}
      {shipment.error && <div className="notice error">{shipment.error.message}</div>}
      {deliver.error && <div className="notice error">{deliver.error.message}</div>}
      {resolveReturn.error && <div className="notice error">{resolveReturn.error.message}</div>}
      {completeReturn.error && <div className="notice error">{completeReturn.error.message}</div>}
    </article>
  );
}

export function ShopStaffPage({ profile }: { profile?: UserProfile }) {
  const { shopId } = useParams();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'CONSULTANT' | 'PACKER'>('PACKER');
  const staff = useQuery({
    queryKey: ['shop-staff', shopId],
    queryFn: () => api.shopStaff(shopId ?? ''),
    enabled: Boolean(profile && shopId && profile.activeWorkspace.id === shopId && profile.activeWorkspace.role === 'OWNER')
  });
  const addStaff = useMutation({
    mutationFn: () => api.addShopStaff(shopId ?? '', email.trim(), role),
    onSuccess: async () => {
      setEmail('');
      await queryClient.invalidateQueries({ queryKey: ['shop-staff', shopId] });
    }
  });
  const removeStaff = useMutation({
    mutationFn: (membershipId: string) => api.removeShopStaff(shopId ?? '', membershipId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['shop-staff', shopId] })
  });

  if (!profile || !shopId || profile.activeWorkspace.id !== shopId || profile.activeWorkspace.role !== 'OWNER') {
    return <div className="notice error page-state">Chuyển sang workspace chủ cửa hàng để quản lý nhân viên.</div>;
  }

  return (
    <section className="page-section">
      <div className="eyebrow">PHÂN QUYỀN CỬA HÀNG</div>
      <h1 className="page-title">Nhân viên</h1>
      <form className="seller-form staff-form" onSubmit={(event) => { event.preventDefault(); addStaff.mutate(); }}>
        <label>Email tài khoản đã đăng ký<input type="email" value={email} maxLength={191} required onChange={(event) => setEmail(event.target.value)} /></label>
        <label>Vai trò
          <select
            value={role}
            onChange={(event) => {
              if (event.target.value === 'CONSULTANT' || event.target.value === 'PACKER') {
                setRole(event.target.value);
              }
            }}
          >
            <option value="PACKER">Đóng gói</option>
            <option value="CONSULTANT">Tư vấn và xử lý hoàn hàng</option>
          </select>
        </label>
        <button className="button button-primary" disabled={addStaff.isPending || !email.trim()}>
          {addStaff.isPending ? 'Đang cấp quyền...' : 'Thêm nhân viên'}
        </button>
        {addStaff.error && <div className="notice error">{addStaff.error.message}</div>}
      </form>
      <h2 className="staff-heading">Tài khoản có quyền truy cập</h2>
      {staff.isPending && <div className="state-card">Đang tải nhân viên...</div>}
      {staff.isError && <div className="notice error">{staff.error.message}</div>}
      <div className="staff-list">
        {staff.data?.map((member) => (
          <article className="staff-row" key={member.id}>
            <div><strong>{member.user.fullName}</strong><span>{member.user.email} · {member.role}</span></div>
            {member.role !== 'OWNER' && (
              <button className="button button-quiet" disabled={removeStaff.isPending} onClick={() => removeStaff.mutate(member.id)}>
                Thu hồi quyền
              </button>
            )}
          </article>
        ))}
      </div>
      {removeStaff.error && <div className="notice error">{removeStaff.error.message}</div>}
    </section>
  );
}
