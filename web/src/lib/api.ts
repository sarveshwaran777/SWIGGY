export const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "http://localhost:8000/api/v1";
export const API_ORIGIN = API_BASE.replace(/\/api\/v1\/?$/, "");

/** Resolve a relative asset path (serving bundled /uploads/seed/* from web origin directly). */
export function assetUrl(path?: string | null) {
  if (!path) return "";
  if (/^(https?:)?\/\//i.test(path) || path.startsWith("data:") || path.startsWith("blob:")) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (normalized.startsWith("/uploads/seed/")) return normalized;
  return `${API_ORIGIN}${normalized}`;
}

export type User = {
  id: string;
  email: string;
  full_name: string;
  role: "student" | "vendor" | "admin";
  campus_id?: string | null;
  phone?: string | null;
  institute_name?: string | null;
  is_active: boolean;
  vendor_id?: string | null;
  student_id_code?: string | null;
  department?: string | null;
  year_of_study?: string | null;
  dietary_pref?: string | null;
  allergies?: string | null;
  preferred_cuisines?: string | null;
  notif_prefs?: Record<string, boolean> | null;
};

/** Upload a file to an authenticated multipart endpoint. */
export async function apiUpload<T>(path: string, field: string, file: File): Promise<T> {
  const { access } = getTokens();
  const headers = new Headers();
  if (access) headers.set("Authorization", `Bearer ${access}`);
  const fd = new FormData();
  fd.append(field, file);
  const res = await fetch(`${API_BASE}${path}`, { method: "POST", headers, body: fd });
  if (!res.ok) {
    let msg = `Upload failed (${res.status})`;
    try { const data = await res.json(); msg = (data as any).detail || msg; } catch {}
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export function getTokens() {
  if (typeof window === "undefined") return { access: null as string | null, refresh: null as string | null };
  return {
    access: localStorage.getItem("cp_access"),
    refresh: localStorage.getItem("cp_refresh"),
  };
}

export function setTokens(access: string, refresh: string) {
  localStorage.setItem("cp_access", access);
  localStorage.setItem("cp_refresh", refresh);
}

export function clearTokens() {
  localStorage.removeItem("cp_access");
  localStorage.removeItem("cp_refresh");
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const { access } = getTokens();
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (access) headers.set("Authorization", `Bearer ${access}`);
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      msg = (data as any).detail || (data as any).message || msg;
    } catch {}
    throw new Error(msg);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return text ? JSON.parse(text) : (undefined as T);
}

export function formatPaise(paise: number) {
  return `Rs ${(paise / 100).toFixed(2)}`;
}

export function statusColor(status: string) {
  const map: Record<string, string> = {
    placed: "bg-blue-50 text-blue-700",
    accepted: "bg-brand-50 text-brand-700",
    preparing: "bg-amber-50 text-amber-700",
    ready: "bg-green-50 text-green-700",
    completed: "bg-gray-100 text-gray-700",
    cancelled: "bg-red-50 text-red-700",
    rejected: "bg-red-50 text-red-700",
    pending: "bg-amber-50 text-amber-700",
    reviewed: "bg-blue-50 text-blue-700",
    resolved: "bg-green-50 text-green-700",
    escalated: "bg-red-50 text-red-700",
    open: "bg-green-50 text-green-700",
    closed: "bg-gray-100 text-gray-700",
    approved: "bg-brand-50 text-brand",
    paid: "bg-green-50 text-green-700",
    cancellation_fee_due: "bg-red-50 text-red-700",
    not_charged: "bg-gray-100 text-gray-700",
  };
  return map[status] || "bg-gray-100 text-gray-700";
}
