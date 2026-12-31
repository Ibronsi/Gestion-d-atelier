import { authFetch } from './firebase';

export type Category = 'homme' | 'femme';
export type OrderStatus =
  | 'mesure_prise'
  | 'tissu_achete'
  | 'en_couture'
  | 'essayage'
  | 'pret'
  | 'livre';
export type UserRole = 'admin' | 'employe';
export type PaymentMethod = 'especes' | 'mobile_money' | 'carte' | 'virement' | 'autre';
export type WorkshopPlan = 'essai' | 'pro' | 'studio';
export type CurrencyCode = 'FCFA' | 'XOF' | 'XAF' | 'EUR' | 'USD' | 'MAD' | 'GNF';

export interface WorkshopInfo {
  id: number;
  name: string;
  slug: string;
  phone: string | null;
  address: string | null;
  currency: CurrencyCode | string;
  plan: WorkshopPlan;
  createdAt: string;
}

export interface WorkshopSummaryResponse {
  workshop: WorkshopInfo;
  stats: {
    clientsCount: number;
    ordersCount: number;
    teamCount: number;
  };
}

export interface AppUser {
  id: number;
  workshopId: number;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
  pending: boolean;
}

export type AuthSessionResponse =
  | {
      status: 'active';
      user: AppUser;
      workshop: WorkshopInfo;
    }
  | {
      status: 'onboarding';
      email: string;
      name: string;
    };

export interface ClientSummary {
  id: number;
  name: string;
  phone: string;
  notes: string | null;
  createdAt: string;
  orderCount: number;
}

export interface MeasurementItem {
  id: number;
  clientId: number;
  values: Record<string, string>;
  takenAt: string;
}

export interface OrderSummary {
  id: number;
  clientId: number;
  clientName: string;
  category: Category;
  description: string;
  fabric: string | null;
  totalPrice: number;
  deposit: number;
  remaining: number;
  deliveryDate: string | null;
  status: OrderStatus;
  trackingToken?: string | null;
  createdAt: string;
}

export interface PublicTrackingResponse {
  workshop: {
    name: string;
    phone: string | null;
    address: string | null;
    currency: string;
  };
  order: {
    id: number;
    clientName: string;
    category: Category;
    description: string;
    fabric: string | null;
    status: OrderStatus;
    deliveryDate: string | null;
    totalPrice: number;
    deposit: number;
    remaining: number;
    createdAt: string;
  };
  statusHistory: {
    status: OrderStatus;
    changedAt: string;
  }[];
}

export interface PaymentItem {
  id: number;
  orderId: number;
  amount: number;
  method: PaymentMethod;
  note: string | null;
  paidAt: string;
}

export interface StatusHistoryItem {
  id: number;
  orderId: number;
  status: OrderStatus;
  changedAt: string;
}

export interface ClientDetail extends ClientSummary {
  orders: OrderSummary[];
  measurements: MeasurementItem[];
}

export interface OrderDetail extends OrderSummary {
  clientPhone: string;
  clientNotes: string | null;
  statusHistory: StatusHistoryItem[];
  measurements: MeasurementItem[];
  payments: PaymentItem[];
}

export interface PortfolioItem {
  id: number;
  title: string;
  category: Category;
  imageUrl: string;
  createdAt: string;
}

export interface DashboardData {
  counts: Record<string, number>;
  upcoming: OrderSummary[];
  totalRevenue: number;
  totalOutstanding: number;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await authFetch(`${API_BASE}${path}`, init);
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : null;
  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Erreur ${response.status}`;
    throw new Error(message);
  }
  return data as T;
}

export async function checkHealth(): Promise<{ status: string }> {
  const res = await fetch(`${API_BASE}/api/healthz`);
  if (!res.ok) throw new Error('Indisponible');
  return res.json();
}

export async function getPublicTracking(token: string): Promise<PublicTrackingResponse> {
  const res = await fetch(`${API_BASE}/api/public/tracking/${encodeURIComponent(token)}`);
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;
  if (!res.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : 'Lien de suivi introuvable ou expiré.';
    throw new Error(message);
  }
  return data as PublicTrackingResponse;
}

export const api = {
  me: () => request<AuthSessionResponse>('/api/auth/me'),
  completeOnboarding: (data: {
    workshopName: string;
    ownerName?: string;
    phone?: string;
    address?: string;
    currency: CurrencyCode;
  }) =>
    request<Extract<AuthSessionResponse, { status: 'active' }>>('/api/auth/onboarding', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getWorkshop: () => request<WorkshopSummaryResponse>('/api/workshop'),
  updateWorkshop: (data: {
    name?: string;
    phone?: string | null;
    address?: string | null;
    currency?: CurrencyCode;
  }) =>
    request<WorkshopInfo>('/api/workshop', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  dashboard: () => request<DashboardData>('/api/dashboard'),

  listClients: (search?: string) =>
    request<ClientSummary[]>(
      `/api/clients${search?.trim() ? `?search=${encodeURIComponent(search.trim())}` : ''}`,
    ),
  getClient: (id: number) => request<ClientDetail>(`/api/clients/${id}`),
  createClient: (data: { name: string; phone: string; notes?: string }) =>
    request<ClientSummary>('/api/clients', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateClient: (id: number, data: { name?: string; phone?: string; notes?: string | null }) =>
    request<ClientSummary>(`/api/clients/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteClient: (id: number) =>
    request<{ deleted: true; id: number }>(`/api/clients/${id}`, {
      method: 'DELETE',
    }),

  createMeasurement: (clientId: number, values: Record<string, string>) =>
    request<MeasurementItem>(`/api/clients/${clientId}/measurements`, {
      method: 'POST',
      body: JSON.stringify({ values }),
    }),
  deleteMeasurement: (clientId: number, measurementId: number) =>
    request<{ deleted: true; id: number }>(`/api/clients/${clientId}/measurements/${measurementId}`, {
      method: 'DELETE',
    }),

  listOrders: (params?: { status?: string; category?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.category) qs.set('category', params.category);
    if (params?.search?.trim()) qs.set('search', params.search.trim());
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<OrderSummary[]>(`/api/orders${suffix}`);
  },
  getOrder: (id: number) => request<OrderDetail>(`/api/orders/${id}`),
  createOrder: (data: {
    clientId: number;
    category: Category;
    description: string;
    fabric?: string;
    totalPrice: number;
    deposit: number;
    paymentMethod?: PaymentMethod;
    deliveryDate?: string | null;
  }) =>
    request<OrderSummary>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateOrder: (
    id: number,
    data: {
      category?: Category;
      description?: string;
      fabric?: string | null;
      totalPrice?: number;
      deliveryDate?: string | null;
    },
  ) =>
    request<OrderSummary>(`/api/orders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  updateOrderStatus: (id: number, status: OrderStatus) =>
    request<OrderSummary>(`/api/orders/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  regenerateTrackingToken: (id: number) =>
    request<{ id: number; trackingToken: string }>(`/api/orders/${id}/tracking-token`, {
      method: 'POST',
    }),
  deleteOrder: (id: number) =>
    request<{ deleted: true; id: number }>(`/api/orders/${id}`, {
      method: 'DELETE',
    }),

  addPayment: (orderId: number, data: { amount: number; method: PaymentMethod; note?: string }) =>
    request<{ payment: PaymentItem; totalPaid: number }>(`/api/orders/${orderId}/payments`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  deletePayment: (orderId: number, paymentId: number) =>
    request<{ deleted: true; id: number; totalPaid: number }>(
      `/api/orders/${orderId}/payments/${paymentId}`,
      { method: 'DELETE' },
    ),

  listPortfolio: (category?: string) =>
    request<PortfolioItem[]>(
      `/api/portfolio${category ? `?category=${encodeURIComponent(category)}` : ''}`,
    ),
  createPortfolioItem: (data: { title: string; category: Category; imageUrl: string }) =>
    request<PortfolioItem>('/api/portfolio', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  deletePortfolioItem: (id: number) =>
    request<{ deleted: true; id: number }>(`/api/portfolio/${id}`, {
      method: 'DELETE',
    }),

  listUsers: () => request<AppUser[]>('/api/users'),
  inviteUser: (data: { name: string; email: string; role: UserRole }) =>
    request<AppUser>('/api/users', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateUser: (id: number, data: { name?: string; role?: UserRole }) =>
    request<AppUser>(`/api/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteUser: (id: number) =>
    request<{ deleted: true; id: number }>(`/api/users/${id}`, {
      method: 'DELETE',
    }),
};

export function isSafeImageUrl(url: string): boolean {
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(url)) {
    return true;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function compressImageFile(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
    throw new Error('Format non supporté. Choisissez une image PNG, JPG, WebP ou GIF.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('L’image dépasse 10 Mo.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossible de lire le fichier.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Image invalide.'));
      img.onload = () => {
        const maxWidth = 1200;
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Impossible de traiter l’image.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        if (dataUrl.length > 2_400_000) {
          reject(new Error('L’image compressée reste trop volumineuse. Choisissez une photo plus légère.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
