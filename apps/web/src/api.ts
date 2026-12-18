export interface Workspace {
  id: string;
  name: string;
  role: string;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  hasPassword?: boolean;
  isPlatformAdmin: boolean;
  isCourier: boolean;
  affiliateStatus: string | null;
  activeWorkspace: { id: string; role: string };
  workspaces: Workspace[];
}

export interface CustomerAddress extends CheckoutAddress {
  id: string;
  label: string;
  isDefault: boolean;
}

export interface ProductMedia {
  id?: string;
  url: string;
  type: 'IMAGE' | 'VIDEO';
  position?: number;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  description: string;
  brand: string | null;
  categoryId?: string | null;
  category?: { id: string; name: string } | null;
  media?: ProductMedia[];
  shop: { id: string; name: string; slug: string };
  soldCount?: number;
  recommendationReason?: string;
  recommendations?: Product[];
  variants: {
    id: string;
    sku: string;
    name: string;
    attributes: Record<string, string>;
    priceVnd: number;
    stockQuantity: number;
    inStock: boolean;
  }[];
}

export interface VisualSearchResult {
  product: Product;
  similarityScore: number;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  senderId: string | null;
  senderRole: 'BUYER' | 'SHOP' | 'BOT';
  body: string;
  createdAt: string;
  sender: { id: string; fullName: string } | null;
}

export interface ChatThread {
  id: string;
  buyerId: string;
  shopId: string;
  updatedAt: string;
  buyer?: { id: string; fullName: string };
  shop: { id: string; name: string };
  contextProductId: string | null;
  contextSku: string | null;
  contextProduct: { id: string; name: string } | null;
  messages: ChatMessage[];
}

export interface AiMessage {
  id: string;
  conversationId: string;
  role: 'USER' | 'ASSISTANT';
  body: string;
  createdAt: string;
}

export interface AiConversation {
  id: string;
  title: string;
  questionCount: number;
  updatedAt: string;
  messages: AiMessage[];
}

export interface AdminDashboard {
  metrics: {
    userCount: number;
    courierCount: number;
    shopCount: number;
    approvedShopCount: number;
    pendingShopCount: number;
    activeProductCount: number;
    orderCount: number;
    pendingOrderCount: number;
    inTransitShipmentCount: number;
    deliveredShipmentCount: number;
    pendingAffiliateCount: number;
    activeEventCount: number;
    salesVnd: number;
  };
  finance: {
    platformFeeVnd: number;
    platformVoucherCostVnd: number;
    affiliateCostVnd: number;
    shippingMarginVnd: number;
    packageRevenueVnd: number;
    netPlatformResultVnd: number;
  };
  recentOrders: {
    id: string;
    status: string;
    subtotalVnd: number;
    createdAt: string;
    shop: { name: string };
  }[];
}

export interface ShopDashboard {
  salesVnd: number;
  voucherCostVnd: number;
  platformFeeVnd: number;
  payableVnd: number;
  profitEstimateVnd: number;
  orderCount: number;
  pendingOrderCount: number;
  inProgressOrderCount: number;
  deliveredOrderCount: number;
}

export interface AffiliateDashboard {
  salesVnd: number;
  incomeVnd: number;
  profitVnd: number;
  pendingVnd: number;
  availableVnd: number;
  paidVnd: number;
  orderCount: number;
  clickCount: number;
}

export interface CourierDashboard {
  assignedCount: number;
  inTransitCount: number;
  deliveredCount: number;
  shipments: {
    id: string;
    carrier: string;
    trackingNumber: string;
    status: string;
    shopOrder: {
      id: string;
      status: string;
      shop: { id: string; name: string };
      order: {
        id: string;
        recipientName: string;
        recipientPhone: string;
        addressLine: string;
        province: string;
      };
      items: { productName: string; quantity: number }[];
    };
  }[];
}

export interface UserNotification {
  id: string;
  type: 'ORDER_STATUS' | 'APPLICATION_STATUS';
  title: string;
  body: string;
  orderId: string | null;
  readAt: string | null;
  createdAt: string;
  order: { id: string } | null;
}

export interface WorkspaceApplication {
  id: string;
  type: 'SELLER' | 'KOL';
  status: 'DRAFT' | 'PENDING' | 'NEEDS_CHANGES' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  payload: Record<string, string>;
  reviewNote: string | null;
  reviewerId: string | null;
  submittedAt: string;
  reviewedAt: string | null;
  workspaceId: string | null;
  user?: { id: string; fullName: string; email: string };
  reviewer?: { id: string; fullName: string; email: string } | null;
}

export interface NotificationList {
  items: UserNotification[];
  unreadCount: number;
}

export interface CartLine {
  variantId: string;
  productId: string;
  productName: string;
  variantName: string;
  sku: string;
  shopId: string;
  shopName: string;
  unitPriceVnd: number;
  stockQuantity: number;
  quantity: number;
}

export interface CheckoutAddress {
  recipientName: string;
  recipientPhone: string;
  addressLine: string;
  province: string;
}

export interface CheckoutLineInput {
  variantId: string;
  quantity: number;
  expectedUnitPriceVnd?: number;
}

export interface CheckoutQuote {
  recipientName: string;
  recipientPhone: string;
  addressLine: string;
  province: string;
  items: {
    variantId: string;
    productId: string;
    productName: string;
    variantName: string;
    sku: string;
    shopId: string;
    shopName: string;
    unitPriceVnd: number;
    expectedUnitPriceVnd?: number;
    quantity: number;
    subtotalVnd: number;
    availableQuantity: number;
    priceChanged: boolean;
  }[];
  shops: { shopId: string; shopName: string; subtotalVnd: number; shippingFeeVnd: number; discountVnd: number }[];
  subtotalVnd: number;
  shippingFeeVnd: number;
  discountVnd: number;
  totalVnd: number;
  voucher: { id: string; code: string } | null;
  canPlaceOrder: boolean;
  priceChanged: boolean;
  shippingNote: string;
}

export interface Order {
  id: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  recipientName: string;
  recipientPhone: string;
  addressLine: string;
  province: string;
  subtotalVnd: number;
  shippingFeeVnd: number;
  totalVnd: number;
  discountVnd?: number;
  voucherCode?: string | null;
  createdAt: string;
  shopOrders: {
    id: string;
    status: string;
    shopId: string;
    subtotalVnd: number;
    shippingFeeVnd: number;
    shop: { id?: string; name: string };
    shipment: Shipment | null;
    returnRequest: ShopReturnRequest | null;
    items: {
      productId: string;
      productName: string;
      variantName: string;
      sku: string;
      unitPriceVnd: number;
      quantity: number;
      lineTotalVnd: number;
    }[];
  }[];
}

export interface VoucherInput {
  code: string;
  name: string;
  discountType: 'PERCENTAGE' | 'FIXED';
  discountValue: number;
  maxDiscountVnd?: number;
  minimumProductPriceVnd?: number;
  minimumSubtotalVnd?: number;
  maxUses: number;
  maxUsesPerUser?: number;
  budgetVnd: number;
  startsAt: string;
  endsAt: string;
}

export interface VoucherPackage {
  id: string;
  name: string;
  purchasePriceVnd: number;
  discountBudgetVnd: number;
  voucherUses: number;
}

export interface ShopVoucher extends VoucherInput {
  id: string;
  fundingSource: 'PLATFORM' | 'SHOP';
  usedCount: number;
  isActive: boolean;
}

export interface AffiliateLink {
  id: string;
  trackingCode: string;
  clickCount: number;
  product: { id: string; name: string };
}

export interface AffiliateCommission {
  id: string;
  amountVnd: number;
  status: string;
  availableAt: string;
  link: { product: { id: string; name: string } };
  orderItem: { productName: string; quantity: number; shopOrderId: string };
}

export interface Shipment {
  id: string;
  carrier: string;
  trackingNumber: string;
  status: string;
}

export interface ShopReturnRequest {
  id: string;
  reason: string;
  status: string;
  resolutionNote: string | null;
}

export interface ShopStaffMember {
  id: string;
  role: 'OWNER' | 'CONSULTANT' | 'PACKER';
  user: { id: string; email: string; fullName: string; isActive: boolean };
}

export interface ShopOrderRow {
  id: string;
  status: string;
  subtotalVnd: number;
  shippingFeeVnd: number;
  createdAt: string;
  shipment: Shipment | null;
  returnRequest: ShopReturnRequest | null;
  order: {
    id: string;
    status: string;
    paymentMethod: string;
    paymentStatus: string;
    recipientName: string;
    recipientPhone: string;
    addressLine: string;
    province: string;
    createdAt: string;
  };
  items: Order['shopOrders'][number]['items'];
}

export interface CreateProductInput {
  name: string;
  description: string;
  brand?: string;
  categoryId?: string;
  sku: string;
  variantName?: string;
  priceVnd: number;
  stockQuantity: number;
  mediaUrls?: string[];
}

export interface ShopCategory {
  id: string;
  name: string;
}

export interface ShopInventoryProduct {
  id: string;
  name: string;
  description: string;
  brand: string | null;
  categoryId: string | null;
  status: string;
  media: ProductMedia[];
  variants: {
    id: string;
    sku: string;
    name: string;
    priceVnd: number;
    stockQuantity: number;
    imageUrl: string | null;
  }[];
}

export interface AdminProduct extends ShopInventoryProduct {
  shop: { id: string; name: string };
  category: { id: string; name: string } | null;
  updatedAt: string;
}

export interface PromotionVoucher {
  id: string;
  code: string;
  name: string;
  discountType?: 'PERCENTAGE' | 'FIXED';
  discountValue?: number;
  maxDiscountVnd?: number | null;
  minimumSubtotalVnd?: number;
}

export interface PromotionEvent {
  id: string;
  name: string;
  description: string | null;
  startsAt: string;
  endsAt: string;
  shops: { id: string; name: string; slug: string }[];
  products: Product[];
  vouchers: PromotionVoucher[];
}

export interface PromotionEventOptions {
  shops: { id: string; name: string; slug: string }[];
  products: { id: string; name: string; shop: { id: string; name: string } }[];
  vouchers: { id: string; code: string; name: string; fundingSource: 'PLATFORM' | 'SHOP'; shopId: string | null }[];
}

export interface CreatePromotionEventInput {
  name: string;
  description?: string;
  startsAt: string;
  endsAt: string;
  shopIds: string[];
  productIds: string[];
  voucherIds: string[];
}

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = options.body instanceof FormData
    ? options.headers
    : { 'Content-Type': 'application/json', ...options.headers };
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: 'include',
    headers
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { message?: string };
    throw new Error(body.message ?? `Yêu cầu thất bại (${response.status}).`);
  }
  return response.json() as Promise<T>;
}

export const api = {
  mediaUrl: (path: string) => new URL(path, new URL(API_URL, window.location.origin)).toString(),
  oauthUrl: (provider: 'google' | 'facebook') => `${API_URL}/auth/${provider}`,
  me: () => request<UserProfile>('/auth/me'),
  register: (data: { fullName: string; email: string; password: string }) =>
    request<{ user: UserProfile }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  login: (email: string, password: string) =>
    request<{ user: UserProfile }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    }),
  logout: () => request<{ success: boolean }>('/auth/logout', { method: 'POST' }),
  changePassword: (data: { currentPassword?: string; newPassword: string }) =>
    request<{ success: boolean }>('/auth/password', { method: 'POST', body: JSON.stringify(data) }),
  deleteAccount: (data: { currentPassword?: string; confirmation: string }) =>
    request<{ success: boolean }>('/auth/account', { method: 'DELETE', body: JSON.stringify(data) }),
  updateAvatar: (file: File) => {
    const body = new FormData();
    body.append('file', file);
    return request<UserProfile>('/auth/avatar', { method: 'POST', body });
  },
  switchWorkspace: (workspaceId: string) =>
    request<{ user: UserProfile }>('/auth/workspace', {
      method: 'POST',
      body: JSON.stringify({ workspaceId })
    }),
  products: (search: string, categoryId?: string) => {
    const params = new URLSearchParams();
    if (search) params.set('q', search);
    if (categoryId) params.set('categoryId', categoryId);
    const query = params.toString();
    return request<Product[]>(`/products${query ? `?${query}` : ''}`);
  },
  visualSearch: (image: File) => {
    const body = new FormData();
    body.append('file', image);
    return request<VisualSearchResult[]>('/products/visual-search', {
      method: 'POST',
      body
    });
  },
  product: (productId: string) => request<Product>(`/products/${encodeURIComponent(productId)}`),
  chatAssistantStatus: () => request<{ enabled: boolean }>('/chat/assistant/status'),
  chatThreads: () => request<ChatThread[]>('/chat/threads'),
  shopChatThreads: (shopId: string) =>
    request<ChatThread[]>(`/shops/${encodeURIComponent(shopId)}/chat/threads`),
  openChatThread: (shopId: string, productId?: string, sku?: string) =>
    request<ChatThread>('/chat/threads', {
      method: 'POST',
      body: JSON.stringify({ shopId, productId, sku })
    }),
  chatMessages: (threadId: string) =>
    request<ChatMessage[]>(`/chat/threads/${encodeURIComponent(threadId)}/messages`),
  deleteChatMessage: (threadId: string, messageId: string) =>
    request<{ success: boolean }>(
      `/chat/threads/${encodeURIComponent(threadId)}/messages/${encodeURIComponent(messageId)}`,
      { method: 'DELETE' }
    ),
  sendChatMessage: (threadId: string, body: string) =>
    request<ChatMessage>(`/chat/threads/${encodeURIComponent(threadId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body })
    }),
  askChatAssistant: (threadId: string, body: string) =>
    request<ChatMessage[]>(`/chat/threads/${encodeURIComponent(threadId)}/assistant`, {
      method: 'POST',
      body: JSON.stringify({ body })
    }),
  aiConversations: () => request<AiConversation[]>('/chat/ai/conversations'),
  createAiConversation: () =>
    request<AiConversation>('/chat/ai/conversations', { method: 'POST' }),
  deleteAiConversation: (conversationId: string) =>
    request<{ success: boolean }>(`/chat/ai/conversations/${encodeURIComponent(conversationId)}`, {
      method: 'DELETE'
    }),
  aiMessages: (conversationId: string) =>
    request<AiMessage[]>(`/chat/ai/conversations/${encodeURIComponent(conversationId)}/messages`),
  sendAiMessage: (conversationId: string, body: string, context?: { productId?: string; sku?: string }) =>
    request<AiMessage[]>(`/chat/ai/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body, ...context })
    }),
  notifications: () => request<NotificationList>('/me/notifications'),
  myApplications: () => request<WorkspaceApplication[]>('/me/applications'),
  submitApplication: (data: {
    type: 'SELLER' | 'KOL';
    shopName?: string;
    contactPhone?: string;
    introduction?: string;
    channelUrl?: string;
  }) => request<WorkspaceApplication>('/me/applications', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  withdrawApplication: (applicationId: string) =>
    request<WorkspaceApplication>(`/me/applications/${encodeURIComponent(applicationId)}`, { method: 'DELETE' }),
  markNotificationRead: (notificationId: string) =>
    request<UserNotification>(`/me/notifications/${encodeURIComponent(notificationId)}/read`, {
      method: 'PATCH'
    }),
  categories: () => request<ShopCategory[]>('/products/categories'),
  quote: (data: CheckoutAddress & { lines: CheckoutLineInput[]; voucherCode?: string; trackingCode?: string }) =>
    request<CheckoutQuote>('/checkout/quote', { method: 'POST', body: JSON.stringify(data) }),
  placeOrder: (data: CheckoutAddress & { lines: CheckoutLineInput[]; voucherCode?: string; trackingCode?: string }, idempotencyKey: string) =>
    request<Order>('/checkout/orders', {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(data)
    }),
  order: (orderId: string) => request<Order>(`/me/orders/${encodeURIComponent(orderId)}`),
  myOrders: () => request<Order[]>('/me/orders'),
  addresses: () => request<CustomerAddress[]>('/me/addresses'),
  createAddress: (data: Omit<CustomerAddress, 'id'>) =>
    request<CustomerAddress>('/me/addresses', { method: 'POST', body: JSON.stringify(data) }),
  updateAddress: (addressId: string, data: Omit<CustomerAddress, 'id'>) =>
    request<CustomerAddress>(`/me/addresses/${encodeURIComponent(addressId)}`, {
      method: 'PATCH',
      body: JSON.stringify(data)
    }),
  removeAddress: (addressId: string) =>
    request<{ success: boolean }>(`/me/addresses/${encodeURIComponent(addressId)}`, { method: 'DELETE' }),
  createProduct: (shopId: string, data: CreateProductInput) =>
    request<Product>(`/shops/${encodeURIComponent(shopId)}/products`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  uploadProductMedia: async (shopId: string, files: File[]) => {
    const body = new FormData();
    files.forEach((file) => body.append('files', file));
    return request<{ url: string; type: 'IMAGE' | 'VIDEO' }[]>(
      `/shops/${encodeURIComponent(shopId)}/media`,
      { method: 'POST', body }
    );
  },
  updateProduct: (shopId: string, productId: string, data: CreateProductInput) =>
    request<Product>(`/shops/${encodeURIComponent(shopId)}/products/${encodeURIComponent(productId)}`, {
      method: 'PATCH',
      body: JSON.stringify(data)
    }),
  removeProduct: (shopId: string, productId: string) =>
    request<{ success: boolean; archived: boolean }>(
      `/shops/${encodeURIComponent(shopId)}/products/${encodeURIComponent(productId)}`,
      { method: 'DELETE' }
    ),
  shopProducts: (shopId: string) =>
    request<ShopInventoryProduct[]>(`/shops/${encodeURIComponent(shopId)}/products`),
  updateStock: (shopId: string, variantId: string, stockQuantity: number) =>
    request<{ id: string; sku: string; stockQuantity: number }>(
      `/shops/${encodeURIComponent(shopId)}/variants/${encodeURIComponent(variantId)}/stock`,
      { method: 'PATCH', body: JSON.stringify({ stockQuantity }) }
    ),
  shopOrders: (shopId: string) =>
    request<ShopOrderRow[]>(`/shops/${encodeURIComponent(shopId)}/orders`),
  confirmShopOrder: (shopId: string, orderId: string) =>
    request<{ id: string; status: string }>(
      `/shops/${encodeURIComponent(shopId)}/orders/${encodeURIComponent(orderId)}/confirm`,
      { method: 'POST' }
    ),
  shopStaff: (shopId: string) =>
    request<ShopStaffMember[]>(`/shops/${encodeURIComponent(shopId)}/staff`),
  addShopStaff: (shopId: string, email: string, role: 'CONSULTANT' | 'PACKER') =>
    request<ShopStaffMember>(`/shops/${encodeURIComponent(shopId)}/staff`, {
      method: 'POST',
      body: JSON.stringify({ email, role })
    }),
  removeShopStaff: (shopId: string, membershipId: string) =>
    request<{ success: boolean }>(
      `/shops/${encodeURIComponent(shopId)}/staff/${encodeURIComponent(membershipId)}`,
      { method: 'DELETE' }
    ),
  packShopOrder: (shopId: string, shopOrderId: string) =>
    request<{ id: string; status: string }>(
      `/shops/${encodeURIComponent(shopId)}/orders/${encodeURIComponent(shopOrderId)}/pack`,
      { method: 'POST' }
    ),
  createShipment: (shopId: string, shopOrderId: string, carrier: string, trackingNumber: string, courierEmail?: string) =>
    request<Shipment>(
      `/shops/${encodeURIComponent(shopId)}/orders/${encodeURIComponent(shopOrderId)}/shipment`,
      { method: 'POST', body: JSON.stringify({ carrier, trackingNumber, courierEmail: courierEmail || undefined }) }
    ),
  markShopOrderDelivered: (shopId: string, shopOrderId: string) =>
    request<{ id: string; status: string }>(
      `/shops/${encodeURIComponent(shopId)}/orders/${encodeURIComponent(shopOrderId)}/deliver`,
      { method: 'POST' }
    ),
  createReturnRequest: (orderId: string, shopOrderId: string, reason: string) =>
    request<ShopReturnRequest>(
      `/me/orders/${encodeURIComponent(orderId)}/shop-orders/${encodeURIComponent(shopOrderId)}/returns`,
      { method: 'POST', body: JSON.stringify({ reason }) }
    ),
  resolveReturnRequest: (
    shopId: string,
    shopOrderId: string,
    returnRequestId: string,
    action: 'approve' | 'reject',
    resolutionNote?: string
  ) =>
    request<ShopReturnRequest>(
      `/shops/${encodeURIComponent(shopId)}/orders/${encodeURIComponent(shopOrderId)}/returns/${encodeURIComponent(returnRequestId)}/${action}`,
      { method: 'POST', body: JSON.stringify({ resolutionNote }) }
    ),
  completeReturnRequest: (shopId: string, shopOrderId: string, returnRequestId: string) =>
    request<ShopReturnRequest>(
      `/shops/${encodeURIComponent(shopId)}/orders/${encodeURIComponent(shopOrderId)}/returns/${encodeURIComponent(returnRequestId)}/complete`,
      { method: 'POST' }
    ),
  voucherPackages: () => request<VoucherPackage[]>('/voucher-packages'),
  purchaseVoucherPackage: (shopId: string, packageId: string, idempotencyKey: string) =>
    request(`/shops/${encodeURIComponent(shopId)}/voucher-package-purchases`, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({ packageId })
    }),
  shopVouchers: (shopId: string) => request<ShopVoucher[]>(`/shops/${encodeURIComponent(shopId)}/vouchers`),
  shopVoucherBalance: (shopId: string) => request<{ remainingUses: number; remainingBudgetVnd: number }>(`/shops/${encodeURIComponent(shopId)}/voucher-balance`),
  createShopVoucher: (shopId: string, data: VoucherInput) =>
    request(`/shops/${encodeURIComponent(shopId)}/vouchers`, { method: 'POST', body: JSON.stringify(data) }),
  shopFinance: (shopId: string) =>
    request<{ salesVnd: number; voucherCostVnd: number; platformFeeVnd: number; payableVnd: number }>(
      `/shops/${encodeURIComponent(shopId)}/finance`
    ),
  shopDashboard: (shopId: string) =>
    request<ShopDashboard>(`/shops/${encodeURIComponent(shopId)}/dashboard`),
  getAffiliateProfile: () => request<{ status: string; commissionBps: number } | null>('/affiliate/profile'),
  affiliateLinks: () => request<AffiliateLink[]>('/affiliate/links'),
  createAffiliateLink: (productId: string) =>
    request<AffiliateLink>('/affiliate/links', { method: 'POST', body: JSON.stringify({ productId }) }),
  affiliateCommissions: () => request<AffiliateCommission[]>('/affiliate/commissions'),
  affiliateDashboard: () => request<AffiliateDashboard>('/affiliate/dashboard'),
  trackAffiliateClick: (trackingCode: string) =>
    request<{ productId: string; trackingCode: string }>(`/affiliate/links/${encodeURIComponent(trackingCode)}`),
  platformFinance: () =>
    request<{
      platformFeeVnd: number;
      platformVoucherCostVnd: number;
      affiliateCostVnd: number;
      shippingMarginVnd: number;
      packageRevenueVnd: number;
      netPlatformResultVnd: number;
    }>('/admin/reports/financial-summary'),
  adminDashboard: () => request<AdminDashboard>('/admin/dashboard'),
  adminShops: () => request<{ id: string; name: string; status: string }[]>('/admin/shops'),
  adminProducts: (filters: { q?: string; shopId?: string; categoryId?: string; status?: string; page?: number; pageSize?: number }) => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== '') params.set(key, String(value));
    });
    const query = params.toString();
    return request<{ items: AdminProduct[]; total: number; page: number; pageSize: number }>(
      `/admin/products${query ? `?${query}` : ''}`
    );
  },
  createAdminProduct: (shopId: string, data: CreateProductInput) =>
    request<AdminProduct>(`/admin/shops/${encodeURIComponent(shopId)}/products`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateAdminProduct: (productId: string, data: CreateProductInput & { variantId: string; status?: string }) =>
    request<AdminProduct>(`/admin/products/${encodeURIComponent(productId)}`, {
      method: 'PATCH',
      body: JSON.stringify(data)
    }),
  removeAdminProduct: (productId: string) =>
    request<{ success: boolean; archived: boolean }>(`/admin/products/${encodeURIComponent(productId)}`, {
      method: 'DELETE'
    }),
  uploadAdminProductMedia: async (files: File[]) => {
    const body = new FormData();
    files.forEach((file) => body.append('files', file));
    return request<{ url: string; type: 'IMAGE' | 'VIDEO' }[]>('/admin/media', { method: 'POST', body });
  },
  adminApplications: (type?: string, status?: string) => {
    const params = new URLSearchParams();
    if (type) params.set('type', type);
    if (status) params.set('status', status);
    return request<WorkspaceApplication[]>(`/admin/applications${params.size ? `?${params}` : ''}`);
  },
  decideApplication: (
    applicationId: string,
    status: 'APPROVED' | 'REJECTED' | 'NEEDS_CHANGES',
    reviewNote?: string
  ) => request<WorkspaceApplication>(`/admin/applications/${encodeURIComponent(applicationId)}/decision`, {
    method: 'PATCH',
    body: JSON.stringify({ status, reviewNote })
  }),
  courierDashboard: () => request<CourierDashboard>('/courier/dashboard'),
  markCourierShipmentDelivered: (shipmentId: string) =>
    request<{ id: string; status: string }>(`/courier/shipments/${encodeURIComponent(shipmentId)}/deliver`, {
      method: 'POST'
    }),
  promotionEvents: () => request<PromotionEvent[]>('/promotion-events'),
  promotionEventOptions: () => request<PromotionEventOptions>('/admin/promotion-events/options'),
  adminPromotionEvents: () =>
    request<{
      id: string;
      name: string;
      description: string | null;
      startsAt: string;
      endsAt: string;
      isActive: boolean;
      _count: { shops: number; products: number; vouchers: number };
    }[]>('/admin/promotion-events'),
  createPromotionEvent: (data: CreatePromotionEventInput) =>
    request('/admin/promotion-events', { method: 'POST', body: JSON.stringify(data) }),
  pendingAffiliateProfiles: () =>
    request<{ userId: string; user: { fullName: string; email: string } }[]>('/admin/affiliates/pending'),
  pendingVoucherPackagePurchases: () =>
    request<{
      id: string;
      shop: { id: string; name: string };
      package: VoucherPackage;
    }[]>('/admin/voucher-package-purchases/pending'),
  payableAffiliateCommissions: () =>
    request<{ id: string; amountVnd: number; affiliate: { fullName: string; email: string }; orderItem: { productName: string } }[]>(
      '/admin/affiliate-commissions/payable'
    ),
  createPlatformVoucher: (data: VoucherInput) =>
    request('/admin/vouchers', { method: 'POST', body: JSON.stringify(data) }),
  approveAffiliate: (userId: string) =>
    request(`/admin/affiliates/${encodeURIComponent(userId)}/approve`, { method: 'PATCH' }),
  confirmVoucherPackagePurchase: (purchaseId: string) =>
    request(`/admin/voucher-package-purchases/${encodeURIComponent(purchaseId)}/confirm`, { method: 'POST' }),
  createVoucherPackage: (data: Omit<VoucherPackage, 'id'>) =>
    request('/admin/voucher-packages', { method: 'POST', body: JSON.stringify(data) }),
  payAffiliateCommission: (commissionId: string) =>
    request(`/admin/affiliate-commissions/${encodeURIComponent(commissionId)}/pay`, { method: 'POST' })
};
