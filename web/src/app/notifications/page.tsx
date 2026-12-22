"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { apiFetch } from "@/lib/api";
import { notifyNotificationsChanged, subscribeOrdersChanged } from "@/lib/orderSound";

export default function NotificationsPage() {
  const router = useRouter();
  const [items, setItems] = useState<any[]>([]);
  const [err, setErr] = useState("");
  const load = useCallback(() => apiFetch<any[]>("/notifications").then(setItems).catch(e => setErr(e.message)), []);

  useEffect(() => {
    load();
    const t = setInterval(load, 10000);
    const unsub = subscribeOrdersChanged(load);
    return () => { clearInterval(t); unsub(); };
  }, [load]);

  const markAll = async () => {
    await apiFetch("/notifications/read-all", { method: "POST" });
    notifyNotificationsChanged();
    load();
  };

  const openNotification = async (n: any) => {
    if (!n.is_read) {
      try {
        await apiFetch(`/notifications/${n.id}/read`, { method: "POST" });
        notifyNotificationsChanged();
        setItems(prev => prev.map(x => (x.id === n.id ? { ...x, is_read: true } : x)));
      } catch {
        // continue navigation even if mark-read fails
      }
    }
    if (n.link) {
      const m = /^\/vendor\/orders\/([^/]+)$/.exec(n.link);
      router.push(m ? `/vendor/orders?order=${encodeURIComponent(m[1])}` : n.link);
    }
  };

  return (
    <RequireAuth>
      <AppShell title="Notifications" action={<button className="btn-secondary" onClick={markAll}>Mark all read</button>}>
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        <div className="space-y-3">
          {items.map(n => (
            <div
              key={n.id}
              onClick={() => openNotification(n)}
              className={`card p-4 transition-colors ${n.link ? "cursor-pointer hover:border-brand-200" : ""} ${n.is_read ? "opacity-80" : "border-brand-100 bg-brand-50/20"}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-medium text-gray-900">{n.title}</div>
                  <div className="text-sm text-gray-600 mt-1">{n.message}</div>
                  <div className="mt-2 flex items-center gap-3 text-xs text-gray-400">
                    <span>{new Date(n.created_at).toLocaleString()}</span>
                    {n.link && <span className="text-brand font-medium">Open →</span>}
                  </div>
                </div>
                {!n.is_read && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-brand mt-2" />}
              </div>
            </div>
          ))}
          {items.length === 0 && <div className="card p-6 text-sm text-gray-500">No notifications yet.</div>}
        </div>
      </AppShell>
    </RequireAuth>
  );
}
