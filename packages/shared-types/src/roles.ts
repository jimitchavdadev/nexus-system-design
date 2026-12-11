export type UserRole = 'CUSTOMER' | 'RETAILER' | 'ADMIN';

export interface AuthContext {
  userId: string;
  tenantId: string;
  role: UserRole;
  email: string;
  sessionId: string;
}

export interface RequestMeta {
  correlationId: string;
  ip?: string;
}
