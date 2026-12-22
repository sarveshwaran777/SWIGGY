"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { apiFetch, formatPaise, statusColor } from "@/lib/api";
import { subscribeOrdersChanged } from "@/lib/orderSound";

const ACTIVE = ["placed", "accepted", "preparing", "ready"];

export default function OrdersPage() {
  const [orders, setOrders] = useState<any[]>([]);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"active" | "past">("active");

  const load = useCallback(async () => {
    try { setOrders(await apiFetch<any[]>("/orders")); }
    catch (e: any) { setErr(e.message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    const unsub = subscribeOrdersChanged(load);
    return () => { clearInterval(t); unsub(); };
  }, [load]);

  const active = useMemo(() => orders.filter(o => ACTIVE.includes(o.status)), [orders]);
  const past = useMemo(() => orders.filter(o => !ACTIVE.includes(o.status)), [orders]);
  const shown = tab === "active" ? active : past;

  return (
    <RequireAuth roles={["student"]}>
      <AppShell title="My Orders">
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        <div className="mb-4 flex gap-2">
          <button onClick={() => setTab("active")} className={`rounded-full px-4 py-1.5 text-sm ${tab === "active" ? "bg-brand text-white" : "bg-white border border-gray-200 text-gray-700"}`}>Active ({active.length})</button>
          <button onClick={() => setTab("past")} className={`rounded-full px-4 py-1.5 text-sm ${tab === "past" ? "bg-brand text-white" : "bg-white border border-gray-200 text-gray-700"}`}>Past ({past.length})</button>
        </div>
        {loading ? <div className="card p-6 text-sm text-gray-500">Loading orders...</div> : (
          <div className="space-y-3">
            {shown.map(o => (
              <Link key={o.id} href={`/orders/${o.id}`} className="card p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between hover:border-brand-200">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-gray-900">{o.vendor_name || "Campus order"}</span>
                    <span className="font-mono text-xs text-gray-500">{o.order_number || `#${o.pickup_token}`}</span>
                    {o.payment_status === "cancellation_fee_due" && <span className="badge bg-red-50 text-red-700">50% cancellation fee due</span>}
                  </div>
                  <div className="text-sm text-gray-500">{new Date(o.created_at).toLocaleString()} • {formatPaise(o.total_paise)}{o.cancellation_fee_paise > 0 ? ` • Fee ${formatPaise(o.cancellation_fee_paise)}` : ""}</div>
                  <div className="text-xs text-gray-500 mt-1 line-clamp-1">{o.items?.map((i:any)=>`${i.item_name} x${i.quantity}`).join(", ")}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {["completed", "ready"].includes(o.status) && (
                    o.has_feedback ? (
                      <span className="badge bg-green-50 text-green-700">Reviewed ★</span>
                    ) : (
                      <span className="badge bg-brand text-white">Rate order</span>
                    )
                  )}
                  <span className="font-mono text-xs text-gray-500">Token {o.pickup_token}</span>
                  <span className={`badge ${statusColor(o.status)}`}>{o.status}</span>
                </div>
              </Link>
            ))}
            {shown.length === 0 && (
              <div className="card p-6 text-sm text-gray-500">
                {tab === "active" ? "No active orders." : "No past orders yet."} <Link href="/vendors" className="text-brand hover:underline">Browse vendors</Link>
              </div>
            )}
          </div>
        )}
      </AppShell>
    </RequireAuth>
  );
}
