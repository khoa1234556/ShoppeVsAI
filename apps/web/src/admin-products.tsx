import { FormEvent, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, AdminProduct, CreateProductInput, ProductMedia } from './api';

const formatVnd = (amount: number) => `${new Intl.NumberFormat('vi-VN').format(amount)}₫`;
const statusNames: Record<string, string> = {
  ACTIVE: 'Đang bán', HIDDEN: 'Đã ẩn', DRAFT: 'Bản nháp',
  PENDING_REVIEW: 'Chờ duyệt', LOCKED: 'Đã khóa'
};

export function AdminProductsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [shopId, setShopId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [formState, setFormState] = useState<{ product?: AdminProduct; variantId?: string } | null>(null);
  const shops = useQuery({ queryKey: ['admin-shops'], queryFn: api.adminShops });
  const categories = useQuery({ queryKey: ['categories'], queryFn: api.categories });
  const products = useQuery({
    queryKey: ['admin-products', search, shopId, categoryId, status, page],
    queryFn: () => api.adminProducts({
      q: search.trim() || undefined,
      shopId: shopId || undefined,
      categoryId: categoryId || undefined,
      status: status || undefined,
      page,
      pageSize: 20
    })
  });
  const remove = useMutation({
    mutationFn: api.removeAdminProduct,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['admin-products'] })
  });

  const pageCount = Math.max(1, Math.ceil((products.data?.total ?? 0) / 20));
  return (
    <section className="page-section admin-products-page">
      <div className="eyebrow">QUẢN TRỊ SÀN</div>
      <h1 className="page-title">Quản lý sản phẩm</h1>
      <button className="button button-primary" type="button" onClick={() => setFormState({})}>+ Thêm sản phẩm</button>
      {formState && (
        <AdminProductForm
          shops={shops.data ?? []}
          categories={categories.data ?? []}
          product={formState.product}
          variantId={formState.variantId}
          onClose={() => setFormState(null)}
          onSaved={() => {
            setFormState(null);
            void queryClient.invalidateQueries({ queryKey: ['admin-products'] });
          }}
        />
      )}
      {shops.isError && <div className="notice error">{shops.error.message}</div>}
      <div className="admin-product-filters">
        <label>Tìm tên hoặc SKU
          <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Tên sản phẩm / SKU" />
        </label>
        <label>Cửa hàng
          <select value={shopId} onChange={(event) => { setShopId(event.target.value); setPage(1); }}>
            <option value="">Tất cả cửa hàng</option>
            {shops.data?.map((shop) => <option key={shop.id} value={shop.id}>{shop.name}</option>)}
          </select>
        </label>
        <label>Danh mục
          <select value={categoryId} onChange={(event) => { setCategoryId(event.target.value); setPage(1); }}>
            <option value="">Tất cả danh mục</option>
            {categories.data?.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>
        <label>Trạng thái
          <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
            <option value="">Tất cả</option>
            <option value="ACTIVE">Đang bán</option><option value="HIDDEN">Đã ẩn</option>
            <option value="DRAFT">Bản nháp</option><option value="PENDING_REVIEW">Chờ duyệt</option>
            <option value="LOCKED">Đã khóa</option>
          </select>
        </label>
      </div>
      {products.isPending && <div className="state-card">Đang tải sản phẩm...</div>}
      {products.isError && <div className="notice error">{products.error.message}</div>}
      {remove.error && <div className="notice error">{remove.error.message}</div>}
      {products.data?.items.length === 0 && <div className="state-card">Không tìm thấy sản phẩm phù hợp.</div>}
      <div className="inventory-list">
        {products.data?.items.map((product) => (
          <article className="inventory-product admin-product-card" key={product.id}>
            <div className="admin-product-summary">
              {product.media[0]
                ? product.media[0].type === 'VIDEO'
                  ? <video src={api.mediaUrl(product.media[0].url)} />
                  : <img src={api.mediaUrl(product.media[0].url)} alt="" />
                : <div className="admin-product-placeholder">Ảnh sản phẩm</div>}
              <div className="admin-product-info">
                <h2>{product.name}</h2>
                <div className="admin-product-meta"><span>{product.shop.name}</span><span>{product.category?.name ?? 'Chưa phân loại'}</span><span className="status-pill">{statusNames[product.status] ?? product.status}</span></div>
                <small>Cập nhật {new Date(product.updatedAt).toLocaleString('vi-VN')}</small>
              </div>
              <button
                type="button"
                className="button button-quiet"
                disabled={remove.isPending}
                onClick={() => {
                  if (window.confirm(`Xóa sản phẩm "${product.name}"? Nếu sản phẩm đã có đơn hàng, hệ thống chỉ ngừng bán và giữ lịch sử.`)) {
                    remove.mutate(product.id);
                  }
                }}
              >
                Xóa / ngừng bán
              </button>
            </div>
            {product.variants.map((variant) => (
              <div className="inventory-row admin-variant-row" key={variant.id}>
                <div className="admin-variant-info"><strong>{variant.name}</strong><div className="admin-variant-details"><span>SKU: {variant.sku}</span><span>Giá: {formatVnd(variant.priceVnd)}</span><span>Tồn kho: {variant.stockQuantity}</span></div></div>
                <button className="button button-quiet" onClick={() => {
                  setFormState({ product, variantId: variant.id });
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}>Sửa biến thể này</button>
              </div>
            ))}
          </article>
        ))}
      </div>
      <div className="admin-pagination">
        <button className="button button-quiet" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Trước</button>
        <span>Trang {page} / {pageCount} · {products.data?.total ?? 0} sản phẩm</span>
        <button className="button button-quiet" disabled={page >= pageCount} onClick={() => setPage((current) => current + 1)}>Sau</button>
      </div>
    </section>
  );
}

function AdminProductForm({
  shops,
  categories,
  product,
  variantId,
  onClose,
  onSaved
}: {
  shops: { id: string; name: string }[];
  categories: { id: string; name: string }[];
  product?: AdminProduct;
  variantId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const queryClient = useQueryClient();
  const variant = product?.variants.find((item) => item.id === variantId);
  const [media, setMedia] = useState<ProductMedia[]>(product?.media ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const [shopId, setShopId] = useState(product?.shop.id ?? shops[0]?.id ?? '');
  const [status, setStatus] = useState(product?.status ?? 'ACTIVE');
  const save = useMutation({
    mutationFn: async (input: CreateProductInput) => {
      const uploaded = files.length ? await api.uploadAdminProductMedia(files) : [];
      const payload = { ...input, mediaUrls: [...media.map((item) => item.url), ...uploaded.map((item) => item.url)] };
      return product && variant
        ? api.updateAdminProduct(product.id, { ...payload, variantId: variant.id, status })
        : api.createAdminProduct(shopId, payload);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin-products'] });
      onSaved();
    }
  });
  useEffect(() => {
    setMedia(product?.media ?? []);
    setFiles([]);
    setShopId(product?.shop.id ?? shops[0]?.id ?? '');
    setStatus(product?.status ?? 'ACTIVE');
  }, [product, variantId, shops]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    save.mutate({
      name: String(data.get('name') ?? '').trim(),
      description: String(data.get('description') ?? '').trim(),
      brand: String(data.get('brand') ?? '').trim() || undefined,
      categoryId: String(data.get('categoryId') ?? '') || undefined,
      sku: String(data.get('sku') ?? '').trim(),
      variantName: String(data.get('variantName') ?? '').trim() || undefined,
      priceVnd: Number(data.get('priceVnd')),
      stockQuantity: Number(data.get('stockQuantity'))
    });
  };

  return (
    <section className="settings-card admin-product-form">
      <div className="dashboard-panel-heading">
        <h2>{product ? `Sửa ${variant?.name ?? 'sản phẩm'}` : 'Thêm sản phẩm'}</h2>
        <button className="button button-quiet" type="button" onClick={onClose}>Đóng</button>
      </div>
      <form className="seller-form" onSubmit={submit}>
        {!product && (
          <label>Cửa hàng
            <select value={shopId} onChange={(event) => setShopId(event.target.value)} required>
              {shops.map((shop) => <option key={shop.id} value={shop.id}>{shop.name}</option>)}
            </select>
          </label>
        )}
        <div className="seller-form-grid">
          <label>Tên sản phẩm<input name="name" defaultValue={product?.name} minLength={2} maxLength={191} required /></label>
          <label>Thương hiệu<input name="brand" defaultValue={product?.brand ?? ''} maxLength={120} /></label>
          <label>Danh mục
            <select name="categoryId" defaultValue={product?.categoryId ?? ''}>
              <option value="">Chưa phân loại</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </label>
          <label>SKU biến thể<input name="sku" defaultValue={variant?.sku} pattern="[A-Za-z0-9._-]{2,80}" required /></label>
          <label>Tên biến thể<input name="variantName" defaultValue={variant?.name ?? 'Mặc định'} maxLength={120} /></label>
          <label>Giá (₫)<input name="priceVnd" type="number" min={1} max={1000000000} defaultValue={variant?.priceVnd ?? 100000} required /></label>
          <label>Tồn kho<input name="stockQuantity" type="number" min={0} max={1000000} defaultValue={variant?.stockQuantity ?? 0} required /></label>
          {product && <label>Trạng thái
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="ACTIVE">Đang bán</option><option value="HIDDEN">Đã ẩn</option>
              <option value="DRAFT">Bản nháp</option><option value="PENDING_REVIEW">Chờ duyệt</option>
              <option value="LOCKED">Đã khóa</option>
            </select>
          </label>}
        </div>
        <label>Mô tả<textarea name="description" rows={4} defaultValue={product?.description} minLength={5} maxLength={5000} required /></label>
        <label>Ảnh / video<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" multiple onChange={(event) => {
          setFiles((current) => [...current, ...Array.from(event.target.files ?? [])].slice(0, Math.max(0, 8 - media.length)));
          event.target.value = '';
        }} /></label>
        <div className="media-preview-list">
          {media.map((item) => <div className="media-preview" key={item.url}>
            {item.type === 'VIDEO' ? <video src={api.mediaUrl(item.url)} controls /> : <img src={api.mediaUrl(item.url)} alt="" />}
            <button type="button" className="text-button" onClick={() => setMedia((current) => current.filter((entry) => entry.url !== item.url))}>Bỏ tệp</button>
          </div>)}
          {files.map((file, index) => <div className="media-preview" key={`${file.name}-${index}`}>
            <span>{file.name}</span><button type="button" className="text-button" onClick={() => setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))}>Bỏ tệp</button>
          </div>)}
        </div>
        {save.error && <div className="notice error">{save.error.message}</div>}
        <div className="address-form-actions">
          <button type="button" className="button button-quiet" onClick={onClose}>Hủy</button>
          <button className="button button-primary" disabled={save.isPending || (!product && !shopId) || files.length + media.length > 8}>
            {save.isPending ? 'Đang lưu...' : 'Lưu sản phẩm'}
          </button>
        </div>
      </form>
    </section>
  );
}
