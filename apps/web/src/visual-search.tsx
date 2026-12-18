import { ChangeEvent, useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from './api';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export function VisualSearchPage() {
  const [image, setImage] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [fileError, setFileError] = useState('');
  const search = useMutation({ mutationFn: api.visualSearch });

  useEffect(() => {
    if (!image) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(image);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  const chooseImage = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null;
    event.target.value = '';
    setImage(null);
    setFileError('');
    search.reset();
    if (!selected) return;
    if (!selected.type.startsWith('image/')) {
      setFileError('Chọn tệp ảnh JPEG, PNG, WebP hoặc GIF.');
      return;
    }
    if (selected.size > MAX_UPLOAD_BYTES) {
      setFileError('Ảnh không được vượt quá 5 MB.');
      return;
    }
    setImage(selected);
  };

  return (
    <section className="page-section visual-search-page">
      <div className="eyebrow">KHÁM PHÁ BẰNG HÌNH ẢNH</div>
      <h1 className="page-title">Tìm sản phẩm tương tự</h1>
      <p className="visual-search-intro">
        Tải ảnh lên để tìm sản phẩm đang bán có hình ảnh gần giống. Ảnh được xử lý bằng mô hình AI chạy trên máy chủ nội bộ.
      </p>
      <form className="visual-search-form" onSubmit={(event) => {
        event.preventDefault();
        if (image) search.mutate(image);
      }}>
        <label className="visual-search-picker">
          <span>{image ? image.name : 'Chọn ảnh JPEG, PNG, WebP hoặc GIF'}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={chooseImage}
          />
        </label>
        {previewUrl && <img className="visual-search-preview" src={previewUrl} alt="Ảnh dùng để tìm kiếm" />}
        <div className="visual-search-actions">
          <span>Ảnh tối đa 5 MB</span>
          <button className="button button-primary" type="submit" disabled={!image || search.isPending}>
            {search.isPending ? 'Đang tìm...' : 'Tìm sản phẩm'}
          </button>
        </div>
      </form>
      {fileError && <div className="notice error">{fileError}</div>}
      {search.error && <div className="notice error">{search.error.message}</div>}
      {search.isSuccess && search.data.length === 0 && (
        <div className="state-card visual-search-empty">Chưa tìm thấy sản phẩm đang bán có ảnh tương tự.</div>
      )}
      {search.data && search.data.length > 0 && (
        <section className="visual-search-results" aria-live="polite">
          <div className="section-heading">
            <div><div className="eyebrow">GỢI Ý THEO ĐỘ TƯƠNG ĐỒNG</div><h2>Kết quả tìm kiếm</h2></div>
            <div className="product-count">{search.data.length} sản phẩm</div>
          </div>
          <div className="product-grid">
            {search.data.map(({ product, similarityScore }) => {
              const media = product.media?.find((item) => item.type === 'IMAGE');
              const variant = product.variants[0];
              return (
                <Link className="product-card visual-search-card" to={`/products/${product.id}`} key={product.id}>
                  <div className="product-art">
                    {media
                      ? <img src={api.mediaUrl(media.url)} alt={product.name} />
                      : <span>✦</span>}
                    <span className="visual-search-score">{Math.round(similarityScore * 100)}% tương đồng</span>
                  </div>
                  <div className="product-info">
                    <div className="product-shop">{product.shop.name}</div>
                    <h3>{product.name}</h3>
                    <p>{product.description}</p>
                    <div className="product-bottom">
                      <strong>{variant ? new Intl.NumberFormat('vi-VN').format(variant.priceVnd) : 'Liên hệ'}{variant ? '₫' : ''}</strong>
                      <span className={variant?.inStock ? 'stock' : 'stock out'}>
                        {variant?.inStock ? `Còn ${variant.stockQuantity}` : 'Hết hàng'}
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </section>
  );
}
