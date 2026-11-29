export type Id = string;

export interface Address {
  street?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
}

export interface User {
  id: Id;
  username: string;
  email: string;
  firstName?: string;
  lastName?: string;
  avatarUrl?: string;
  companyId?: Id;
  roleIds: Id[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Company {
  id: Id;
  name: string;
  taxId?: string;
  email?: string;
  phone?: string;
  address?: Address;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Role {
  id: Id;
  name: string;
  description?: string;
  permissions: Id[];
  companyId?: Id;
  isActive: boolean;
}

export interface Permission {
  id: Id;
  key: string;
  description?: string;
  module: string;
  companyId?: Id;
  isActive: boolean;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message: string;
}

/** Footwear catalog HTTP contracts; ObjectIds are serialized as strings. */
export type ShoeSizeSystem = 'MX' | 'EU' | 'US' | 'UK' | 'CM';
export interface FootwearModel {
  _id: Id;
  companyId: Id;
  sku: string;
  name: string;
  brand: string;
  model: string;
  category: string;
  description?: string;
  imageUrls: string[];
  /** Fotografías almacenadas (URL firmadas temporales, relativas a la API). */
  images?: ProductPhoto[];
  coverUrl?: string | null;
  isActive: boolean;
}
export interface ProductPhoto {
  _id: Id;
  productId: Id;
  color: string | null;
  colorKey: string | null;
  isPrimary: boolean;
  width: number;
  height: number;
  bytes: number;
  url: string | null;
  thumbUrl: string | null;
}
export interface FootwearVariant {
  _id: Id;
  companyId: Id;
  productId: FootwearModel | null;
  sku: string;
  barcode?: string | null;
  sizeSystem: ShoeSizeSystem;
  size: string;
  color: string;
  cost: number;
  price: number;
  minStock: number;
  imageUrl?: string | null;
  isActive: boolean;
}
export interface PagedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

/** Current stock; inactive/orphan holdings remain visible for reconciliation. */
export interface InventoryBalance {
  productId?: Id;
  variantId?: Id;
  sku: string;
  label: string;
  barcode?: string | null;
  quantity: number;
  minStock: number;
  isActive: boolean;
  price?: number;
  cost?: number;
}
