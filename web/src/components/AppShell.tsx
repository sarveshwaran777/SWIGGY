"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { apiFetch, formatPaise } from "@/lib/api";
import { Bell, BellRing, ChefHat, Clock, Compass, Home, LogOut, Menu, Phone, ShoppingBag, Store, User as UserIcon, Users, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  NOTIFICATIONS_CHANGED_EVENT,
  getSeenAlertIds,
  markSeenAlertIds,
  notifyOrdersChanged,
  playNewOrderSound,
  primeOrderSound,
  subscribeOrdersChanged,
} from "@/lib/orderSound";

const navByRole: Record<string, { href: string; label: string }[]> = {
  student: [
    { href: "/dashboard", label: "Home" },
    { href: "/vendors", label: "Discover" },
    { href: "/orders", label: "Orders" },
    { href: "/groups", label: "Group" },
    { href: "/profile", label: "Profile" },
    { href: "/budget", label: "BudgetBite" },
    { href: "/menu-weekly", label: "MenuFlex" },
    { href: "/polls", label: "MenuVote" },
    { href: "/feedback", label: "FoodVoice" },
  ],
  vendor: [
    { href: "/vendor", label: "Overview" },
    { href: "/vendor/orders", label: "Orders" },
    { href: "/vendor/menu", label: "Menu" },
    { href: "/vendor/slots", label: "Pickup Slots" },
    { href: "/vendor/feedback", label: "Feedback" },
    { href: "/vendor/analytics", label: "Analytics" },
  ],
  admin: [
    { href: "/admin", label: "Overview" },
    { href: "/admin/vendors", label: "Vendors" },
    { href: "/admin/students", label: "Students" },
    { href: "/admin/polls", label: "Polls" },
    { href: "/admin/feedback", label: "Feedback" },
    { href: "/admin/orders", label: "Orders" },
    { href: "/admin/audit", label: "Audit Logs" },
  ],
};

type VendorAlert = {
  id: string;
  order_number?: string | null;
  pickup_token: string;
  student_name: string;
  student_phone?: string | null;
  total_paise: number;
  notes?: string | null;
  pickup_slot?: { slot_date: string; start_time: string; end_time: string } | null;
  items_summary: string;
  items_count: number;
  created_at: string;
};

type VendorMeta = { id: string; name: string; is_approved: boolean };

export function AppShell({ children, title, subtitle, action }: { children: React.ReactNode; title?: string; subtitle?: string; action?: React.ReactNode }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [newOrders, setNewOrders] = useState(0);
  const [vendorMeta, setVendorMeta] = useState<VendorMeta | null>(null);
  const [toast, setToast] = useState<VendorAlert | null>(null);
  const [toastBusy, setToastBusy] = useState(false);
  const [toastErr, setToastErr] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nav = user ? navByRole[user.role] || [] : [];
  const isVendor = user?.role === "vendor";

  const dismissToast = useCallback(() => {
    setToast(null);
    setToastErr("");
    if (toastTimer.current) { clearTimeout(toastTimer.current); toastTimer.current = null; }
  }, []);

  // Prime audio on the first user gesture so alert chimes are allowed by the browser.
  useEffect(() => {
    const onFirst = () => primeOrderSound();
    window.addEventListener("pointerdown", onFirst, { once: true });
    window.addEventListener("keydown", onFirst, { once: true });
    return () => {
      window.removeEventListener("pointerdown", onFirst);
      window.removeEventListener("keydown", onFirst);
    };
  }, []);

  // Unread notification count (all roles).
  useEffect(() => {
    if (!user) return;
    let active = true;
    const loadUnread = () => apiFetch<{ unread: number }>("/notifications/unread-count")
      .then(r => { if (active) setUnread(r.unread || 0); })
      .catch(() => {});
    loadUnread();
    const t = setInterval(loadUnread, 10000);
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, loadUnread);
    const unsubOrders = subscribeOrdersChanged(loadUnread);
    return () => {
      active = false;
      clearInterval(t);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, loadUnread);
      unsubOrders();
    };
  }, [user]);

  // Live incoming-order alerts for vendors (sound + toast + badge + tab title).
  useEffect(() => {
    if (!user || user.role !== "vendor") {
      setNewOrders(0);
      setVendorMeta(null);
      return;
    }
    let active = true;

    const poll = async () => {
      try {
        const r = await apiFetch<{ vendor?: VendorMeta | null; new_count: number; new_orders: VendorAlert[] }>("/vendor/order-alerts");
        if (!active) return;
        setNewOrders(r.new_count || 0);
        if (r.vendor) setVendorMeta(r.vendor);

        const seen = getSeenAlertIds(user.id);
        const fresh = (r.new_orders || []).filter(o => !seen.has(o.id));
        if (fresh.length > 0) {
          markSeenAlertIds(user.id, fresh.map(o => o.id));
          playNewOrderSound();
          setToastErr("");
          setToast(fresh[0]);
          if (toastTimer.current) clearTimeout(toastTimer.current);
          toastTimer.current = setTimeout(() => setToast(null), 20000);
        }
      } catch { /* keep polling */ }
    };
    poll();
    const t = setInterval(poll, 4000);
    const unsub = subscribeOrdersChanged(poll);
    return () => {
      active = false;
      clearInterval(t);
      unsub();
    };
  }, [user]);

  // Tab title shows pending new orders for vendors.
  useEffect(() => {
    if (!isVendor || typeof document === "undefined") return;
    const base = vendorMeta?.name ? `${vendorMeta.name} · CampusPass` : "CampusPass | Your Campus Food. Your Choice.";
    document.title = newOrders > 0 ? `(${newOrders}) New order${newOrders > 1 ? "s" : ""} · ${vendorMeta?.name || "CampusPass"}` : base;
  }, [isVendor, newOrders, vendorMeta]);

  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  const acceptFromToast = async () => {
    if (!toast) return;
    setToastBusy(true);
    setToastErr("");
    try {
      await apiFetch(`/orders/${toast.id}/status`, { method: "PATCH", body: JSON.stringify({ status: "preparing" }) });
      dismissToast();
      notifyOrdersChanged();
    } catch (e: any) {
      setToastErr(e.message || "Could not accept order");
    } finally {
      setToastBusy(false);
    }
  };

  const badgeFor = (href: string) => (isVendor && href === "/vendor/orders" && newOrders > 0 ? newOrders : 0);

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="sticky top-0 z-30 border-b border-gray-100 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button className="lg:hidden btn-ghost shrink-0 p-2" onClick={() => setOpen(!open)} aria-label="Menu">{open ? <X size={20} /> : <Menu size={20} />}</button>
            <Link href={isVendor ? "/vendor" : "/"} className="flex min-w-0 items-center gap-2">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand text-white font-bold shadow-sm">C</div>
              <div className="min-w-0">
                <div className="text-base font-semibold leading-tight text-ink truncate">CampusPass</div>
                <div className="hidden text-[11px] text-gray-500 xl:block">Your Campus Food. Your Choice.</div>
              </div>
            </Link>
            {isVendor && vendorMeta && (
              <span className="hidden md:inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-700 border border-brand-100 truncate max-w-[200px]">
                <Store size={13} className="shrink-0" /> <span className="truncate">{vendorMeta.name}</span>
              </span>
            )}
          </div>
          <nav className="hidden items-center gap-1 lg:flex">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} className={`relative rounded-lg px-3 py-2 text-sm transition-colors ${pathname === n.href ? "bg-brand-50 font-medium text-brand-700" : "text-gray-600 hover:bg-brand-50 hover:text-brand"}`}>
                {n.label}
                {badgeFor(n.href) > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white alert-ring">{badgeFor(n.href)}</span>
                )}
              </Link>
            ))}
          </nav>
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            {user && (
              <>
                <Link href="/notifications" className="btn-ghost relative p-2" aria-label="Notifications">
                  <Bell size={18} />
                  {unread > 0 && <span className="absolute right-0.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-white">{unread > 9 ? "9+" : unread}</span>}
                </Link>
                <div className="hidden text-right sm:block">
                  <div className="text-sm font-medium text-gray-800">{user.full_name}</div>
                  <div className="text-xs capitalize text-gray-500">{isVendor && vendorMeta ? `${vendorMeta.name} · vendor` : user.role}</div>
                </div>
                <button onClick={logout} className="btn-ghost p-2" aria-label="Logout"><LogOut size={18} /></button>
              </>
            )}
          </div>
        </div>
        {user && (user.role === "vendor" || user.role === "admin") && (
          <div className="flex items-center gap-1.5 overflow-x-auto border-t border-gray-100 bg-gray-50/70 px-4 py-2 lg:hidden">
            {nav.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={`relative shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors ${pathname === n.href ? "bg-brand text-white" : "bg-white border border-gray-200 text-gray-700"}`}
              >
                {n.label}
                {badgeFor(n.href) > 0 && <span className="ml-1 rounded-full bg-red-500 px-1.5 text-[10px] text-white">{badgeFor(n.href)}</span>}
              </Link>
            ))}
          </div>
        )}
        {open && (
          <div className="border-t border-gray-100 bg-white px-4 py-3 lg:hidden">
            {isVendor && vendorMeta && (
              <div className="mb-2 flex items-center gap-1.5 rounded-lg bg-brand-50 px-3 py-1.5 text-xs font-medium text-brand-700">
                <Store size={13} /> {vendorMeta.name}
              </div>
            )}
            <div className="flex flex-col gap-1">
              {nav.map((n) => (
                <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm ${pathname === n.href ? "bg-brand-50 font-medium text-brand-700" : "text-gray-700 hover:bg-brand-50"}`}>
                  {n.label}
                  {badgeFor(n.href) > 0 && <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{badgeFor(n.href)} new</span>}
                </Link>
              ))}
            </div>
          </div>
        )}
      </header>
      <main className={`mx-auto max-w-7xl px-4 py-5 sm:py-6 ${user?.role === "student" ? "pb-24 lg:pb-6" : ""}`}>
        {(title || action) && (
          <div className="mb-5 sm:mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              {title && <h1 className="text-xl sm:text-2xl font-semibold text-ink break-words">{title}</h1>}
              {subtitle && <p className="mt-0.5 text-xs sm:text-sm text-gray-500">{subtitle}</p>}
            </div>
            {action && <div className="flex flex-wrap items-center gap-2 shrink-0">{action}</div>}
          </div>
        )}
        {children}
      </main>

      {user?.role === "student" && (
        <nav className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-5 border-t border-gray-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Student navigation">
          {[
            { href: "/dashboard", label: "Home", icon: Home },
            { href: "/vendors", label: "Discover", icon: Compass },
            { href: "/orders", label: "Orders", icon: ShoppingBag },
            { href: "/groups", label: "Group", icon: Users },
            { href: "/profile", label: "Profile", icon: UserIcon },
          ].map((item) => {
            const active = pathname === item.href || (item.href !== "/dashboard" && pathname?.startsWith(item.href));
            return (
              <Link key={item.href} href={item.href} className={`flex flex-col items-center justify-center py-2 text-[11px] font-medium ${active ? "text-brand font-semibold" : "text-gray-600 hover:text-brand"}`}>
                <item.icon size={18} />
                <span className="mt-0.5">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      )}

      {toast && (
        <div className={`fixed left-4 right-4 sm:left-auto sm:right-4 z-50 sm:w-full sm:max-w-sm animate-pop ${user?.role === "student" ? "bottom-20 lg:bottom-4" : "bottom-4"}`}>
          <div className="overflow-hidden rounded-2xl border border-brand-100 bg-white shadow-orange">
            <div className="flex items-center gap-2 bg-gradient-to-r from-brand to-[#FF9A4D] px-4 py-2.5 text-sm font-semibold text-white">
              <BellRing size={16} className="animate-pulse" />
              <span>New order received{newOrders > 1 ? ` (${newOrders} pending)` : "!"}</span>
              <button onClick={dismissToast} className="ml-auto rounded p-0.5 hover:bg-white/20" aria-label="Dismiss"><X size={15} /></button>
            </div>
            <div className="p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold text-ink">{toast.student_name}</div>
                <div className="font-semibold text-brand">{formatPaise(toast.total_paise)}</div>
              </div>
              <div className="mt-1 text-sm text-gray-700 line-clamp-2">{toast.items_summary}</div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                <span className="font-mono">{toast.order_number || toast.pickup_token}</span>
                {toast.student_phone && <span className="flex items-center gap-1"><Phone size={11} /> {toast.student_phone}</span>}
                {toast.pickup_slot && <span className="flex items-center gap-1"><Clock size={11} /> {toast.pickup_slot.start_time}–{toast.pickup_slot.end_time}</span>}
              </div>
              {toast.notes && <div className="mt-2 rounded bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">Note: {toast.notes}</div>}
              {toastErr && <div className="mt-2 rounded bg-red-50 px-2.5 py-1.5 text-xs text-red-700">{toastErr}</div>}
              <div className="mt-3 flex gap-2">
                <button disabled={toastBusy} onClick={acceptFromToast} className="btn-primary flex-1 px-3 py-2 text-sm">
                  <ChefHat size={15} /> {toastBusy ? "Accepting..." : "Accept & prepare"}
                </button>
                <Link href="/vendor/orders" onClick={dismissToast} className="btn-secondary px-3 py-2 text-sm">View</Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
