import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api, CartLine, Product, UserProfile } from './api';

const formatVnd = (amount: number) => `${new Intl.NumberFormat('vi-VN').format(amount)}₫`;

export function Catalog({ profile }: { profile?: UserProfile }) {
  const [search, setSearch] = useState('');
  const products = useQuery({
    queryKey: ['products', search],
    queryFn: () => api.products(search)
  });

  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">MUA SẮM · KHÁM PHÁ · KẾT NỐI</div>
          <h1>Mỗi lựa chọn tốt,<br /><span>bắt đầu từ đây.</span></h1>
          <p>Khám phá sản phẩm từ các cửa hàng đối tác. Chọn sản phẩm để xem thông tin và gợi ý dành riêng cho bạn.</p>
          <div className="hero-meta">
            <span className="avatar">{profile?.fullName.charAt(0) ?? 'S'}</span>
            <span>{profile ? `Xin chào, ${profile.fullName}` : 'Trải nghiệm với tư cách khách'}</span>
            <span className="dot">·</span>
            <span>{profile?.activeWorkspace.role ?? 'Khách vãng lai'}</span>
          </div>
        </div>
        <div className="hero-card">
          <div className="hero-orbit orbit-one" />
          <div className="hero-orbit orbit-two" />
          <div className="hero-product">✦</div>
          <div className="hero-card-caption"><span>SHOPPEVS AI</span><strong>Khám phá điều bạn cần</strong></div>
          <span className="sparkle sparkle-one">✳</span><span className="sparkle sparkle-two">✦</span>
        </div>
      </section>
      <section className="catalog-section">
        <div className="section-heading">
          <div><div className="eyebrow">ĐƯỢC TUYỂN CHỌN CHO BẠN</div><h2>Sản phẩm nổi bật</h2></div>
          <div className="product-count">{products.data?.length ?? 0} sản phẩm</div>
        </div>
        <form className="search-box" onSubmit={(event) => event.preventDefault()}>
          <span aria-hidden="true">⌕</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm tên sản phẩm hoặc SKU..." aria-label="Tìm sản phẩm" />
          <kbd>TÌM</kbd>
        </form>
        {products.isPending && <div className="state-card">Đang tải sản phẩm...</div>}
        {products.isError && <div className="notice error">Không tải được sản phẩm: {products.error.message}</div>}
        {products.isSuccess && products.data.length === 0 && <div className="state-card">Chưa tìm thấy sản phẩm phù hợp.</div>}
        {products.data && products.data.length > 0 && (
          <div className="product-grid">
            {products.data.map((product) => <ProductCard key={product.id} product={product} />)}
          </div>
        )}
      </section>
    </>
  );
}

export function ProductDetail({ addToCart }: { addToCart: (line: CartLine) => void }) {
  const { productId } = useParams();
  const [searchParams] = useSearchParams();
  const trackingCode = searchParams.get('ref');
  useEffect(() => {
    if (trackingCode) sessionStorage.setItem('affiliate-tracking-code', trackingCode);
  }, [trackingCode]);
  const productQuery = useQuery({
    queryKey: ['product', productId],
    queryFn: () => api.product(productId ?? ''),
    enabled: Boolean(productId)
  });
  const [variantId, setVariantId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);

  if (productQuery.isPending) return <div className="state-card page-state">Đang tải chi tiết sản phẩm...</div>;
  if (productQuery.isError) {
    return <div className="notice error page-state">Không tải được sản phẩm: {productQuery.error.message}</div>;
  }

  const product = productQuery.data;
  const media = product.media ?? [];
  const variant = product.variants.find((item) => item.id === variantId) ?? product.variants[0];
  const addSelected = () => {
    if (!variant || !variant.inStock) return;
    addToCart({
      variantId: variant.id,
      productId: product.id,
      productName: product.name,
      variantName: variant.name,
      sku: variant.sku,
      shopId: product.shop.id,
      shopName: product.shop.name,
      unitPriceVnd: variant.priceVnd,
      stockQuantity: variant.stockQuantity,
      quantity
    });
    setAdded(true);
  };

  return (
    <>
      <div className="breadcrumbs"><Link to="/">Trang chủ</Link><span>/</span><span>{product.name}</span></div>
      <section className="detail-layout">
        <div className="detail-art">
          {media.length
            ? <div className="detail-media-list">
                {media.map((item) => item.type === 'VIDEO'
                  ? <video key={item.id ?? item.url} src={api.mediaUrl(item.url)} controls />
                  : <img key={item.id ?? item.url} src={api.mediaUrl(item.url)} alt={product.name} />)}
              </div>
            : <><span>✦</span><small>ẢNH SẢN PHẨM</small></>}
        </div>
        <div className="detail-info">
          <div className="product-shop">{product.shop.name}{product.category ? ` · ${product.category.name}` : ''}</div>
          <h1>{product.name}</h1>
          {product.brand && <div className="detail-brand">Thương hiệu: {product.brand}</div>}
          <p className="detail-description">{product.description}</p>
          <div className="detail-price">{variant ? formatVnd(variant.priceVnd) : 'Chưa có biến thể'}</div>
          <Link
            className="button button-quiet button-link"
            to={`/messages?shopId=${encodeURIComponent(product.shop.id)}&productId=${encodeURIComponent(product.id)}${variant ? `&sku=${encodeURIComponent(variant.sku)}` : ''}`}
          >
            Trò chuyện với người bán
          </Link>
          <Link
            className="button button-quiet button-link"
            to={`/ai-chat?productId=${encodeURIComponent(product.id)}${variant ? `&sku=${encodeURIComponent(variant.sku)}` : ''}`}
          >
            Hỏi AI về sản phẩm
          </Link>
          {product.variants.length > 1 && (
            <label className="field-label">Phân loại
              <select value={variant?.id ?? ''} onChange={(event) => { setVariantId(event.target.value); setQuantity(1); setAdded(false); }}>
                {product.variants.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.sku}</option>)}
              </select>
            </label>
          )}
          {variant && (
            <>
              <div className="variant-attributes">
                {Object.entries(variant.attributes ?? {}).map(([key, value]) => (
                  <span key={key}>{key}: {String(value)}</span>
                ))}
                <span>SKU: {variant.sku}</span>
              </div>
              <div className="detail-stock">{variant.inStock ? `Còn ${variant.stockQuantity} sản phẩm` : 'Hiện đã hết hàng'}</div>
              {variant.inStock && (
                <div className="buy-controls">
                  <label className="quantity-control">Số lượng
                    <input type="number" min={1} max={variant.stockQuantity} value={quantity} onChange={(event) => setQuantity(Math.max(1, Math.min(variant.stockQuantity, Number(event.target.value) || 1)))} />
                  </label>
                  <button className="button button-primary" disabled={!variant.inStock} onClick={addSelected}>Thêm vào giỏ</button>
                </div>
              )}
              {added && <div className="notice success">Đã thêm sản phẩm vào giỏ hàng.</div>}
            </>
          )}
        </div>
      </section>
      <section className="recommendation-section">
        <div className="section-heading">
          <div><div className="eyebrow">GỢI Ý DỰA TRÊN SẢN PHẨM BẠN ĐANG XEM</div><h2>Có thể bạn cũng thích</h2></div>
        </div>
        {product.recommendations?.length ? (
          <div className="product-grid">
            {product.recommendations.map((item) => <ProductCard key={item.id} product={item} />)}
          </div>
        ) : (
          <div className="state-card">Chưa có sản phẩm bán chạy hoặc cùng danh mục để gợi ý.</div>
        )}
      </section>
    </>
  );
}

export function ProductCard({ product }: { product: Product }) {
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
        {product.recommendationReason && (
          <div className="recommendation-reason">
            {product.recommendationReason}{product.soldCount ? ` · ${product.soldCount} đã đặt` : ''}
          </div>
        )}
        <div className="product-bottom">
          <strong>{variant ? formatVnd(variant.priceVnd) : 'Liên hệ'}</strong>
          <span className={variant?.inStock ? 'stock' : 'stock out'}>{variant?.inStock ? `Còn ${variant.stockQuantity}` : 'Hết hàng'}</span>
        </div>
        {variant && <div className="sku">SKU · {variant.sku}</div>}
      </div>
    </Link>
  );
}
