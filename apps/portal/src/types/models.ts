export interface AuthUser {
  id: string;
  tenantId: string;
  email: string;
  role: 'CUSTOMER' | 'RETAILER' | 'ADMIN';
  fullName: string;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export interface Product {
  id: string;
  store_id: string;
  title: string;
  description: string;
  category: string;
  price_cents: number;
  currency: string;
  version: number;
  on_hand: number;
  reserved: number;
}

export interface CartItem {
  id: string;
  product_id: string;
  qty: number;
  title: string;
  price_cents: number;
  available: number;
}

export interface OrderRecord {
  id: string;
  status: string;
  total_cents: number;
  currency: string;
  payment_status?: string;
  tx_ref?: string;
  created_at: string;
}

export interface NotificationRecord {
  id: string;
  title: string;
  body: string;
  status: string;
  attempts: number;
  created_at: string;
}
