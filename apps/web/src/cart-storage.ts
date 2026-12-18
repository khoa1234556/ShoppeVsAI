import { CartLine } from './api';

const CART_STORAGE_PREFIX = 'shoppe-vs-ai:cart:v1:';

function isCartLine(value: unknown): value is CartLine {
  if (typeof value !== 'object' || value === null) return false;
  const line = value as Record<string, unknown>;
  return typeof line.variantId === 'string'
    && typeof line.productId === 'string'
    && typeof line.productName === 'string'
    && typeof line.variantName === 'string'
    && typeof line.sku === 'string'
    && typeof line.shopId === 'string'
    && typeof line.shopName === 'string'
    && typeof line.unitPriceVnd === 'number'
    && Number.isFinite(line.unitPriceVnd)
    && typeof line.stockQuantity === 'number'
    && Number.isFinite(line.stockQuantity)
    && typeof line.quantity === 'number'
    && Number.isFinite(line.quantity);
}

function storageKey(ownerId: string) {
  return `${CART_STORAGE_PREFIX}${encodeURIComponent(ownerId)}`;
}

export function loadCart(storage: Storage, ownerId: string): CartLine[] {
  const key = storageKey(ownerId);
  const value = storage.getItem(key);
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.every(isCartLine)) {
      return parsed.filter((line) => line.quantity > 0 && line.stockQuantity >= 0);
    }
  } catch {
    storage.removeItem(key);
    return [];
  }
  storage.removeItem(key);
  return [];
}

export function saveCart(storage: Storage, ownerId: string, cart: CartLine[]) {
  storage.setItem(storageKey(ownerId), JSON.stringify(cart));
}

export function removeCart(storage: Storage, ownerId: string) {
  storage.removeItem(storageKey(ownerId));
}
