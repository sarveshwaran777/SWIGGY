"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { PickupQrScannerModal } from "@/components/PickupQrScannerModal";
import { apiFetch, formatPaise, statusColor } from "@/lib/api";
import { notifyOrdersChanged, playNewOrderSound, setSoundEnabled, soundEnabled, subscribeOrdersChanged } from "@/lib/orderSound";
import Link from "next/link";
import { BellRing, ChefHat, CheckCircle2, Flame, ArrowRight, Phone, Clock, PackageCheck, Volume2, VolumeX, XCircle, RefreshCw, QrCode } from "lucide-react";

function slotDisplay(slot: any) {
  if (!slot) return "ASAP / No slot";
  return `${slot.slot_date} · ${slot.start_time}–${slot.end_time}`;
}

export default function VendorOverview() {
  const [data, setData] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [token, setToken] = useState<Record<string, string>>({});
  const [sound, setSound] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanTarget, setScanTarget] = useState<any | null>(null);

  useEffect(() => { setSound(soundEnabled()); }, []);

  const loadDashboard = useCallback(() => apiFetch<any>("/vendor/dashboard").then(setData).catch(e => setErr(e.message)), []);
  const loadOrders = useCallback(() => apiFetch<any[]>("/vendor/orders").then(rows => { setOrders(rows); setUpdatedAt(new Date()); }).catch(() => {}), []);

  useEffect(() => {
    loadDashboard();
    loadOrders();
    const t1 = setInterval(loadOrders, 4000);
    const t2 = setInterval(loadDashboard, 10000);
    const unsub = subscribeOrdersChanged(() => { loadOrders(); loadDashboard(); });
    return () => { clearInterval(t1); clearInterval(t2); unsub(); };
  }, [loadDashboard, loadOrders]);

  const newOrders = useMemo(() => orders.filter(o => o.status === "placed"), [orders]);
  const inKitchen = useMemo(() => orders.filter(o => ["accepted", "preparing", "ready"].includes(o.status)), [orders]);

  const updateStatus = async (id: string, status: string, confirmText?: string) => {
    if (confirmText && !confirm(confirmText)) return;
    setErr(""); setMsg(""); setBusyId(id);
    try {
      await apiFetch(`/orders/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
      setMsg(status === "preparing" ? "Order accepted — now preparing." : `Order marked ${status}.`);
      await Promise.all([loadOrders(), loadDashboard()]);
      notifyOrdersChanged();
    } catch (e: any) { setErr(e.message); }
    finally { setBusyId(null); }
  };

  const verifyPickup = async (id: string) => {
    setErr(""); setMsg(""); setBusyId(id);
    try {
      await apiFetch(`/orders/${id}/verify-pickup`, { method: "POST", body: JSON.stringify({ token: (token[id] || "").trim() }) });
      setToken(t => ({ ...t, [id]: "" }));
      setMsg("Pickup verified — order completed.");
      await Promise.all([loadOrders(), loadDashboard()]);
      notifyOrdersChanged();
    } catch (e: any) { setErr(e.message); }
    finally { setBusyId(null); }
  };

  const toggleSound = () => {
    const next = !sound;
    setSound(next);
    setSoundEnabled(next);
    if (next) playNewOrderSound(true);
  };

  const m = data?.metrics;

  return (
    <RequireAuth roles={["vendor"]}>
      <AppShell
        title={data?.vendor?.name ? `${data.vendor.name} · Dashboard` : "Vendor Dashboard"}
        subtitle={updatedAt ? `Live order desk · synced ${updatedAt.toLocaleTimeString()}` : "Live order desk"}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn-primary flex items-center gap-1.5" onClick={() => { setScanTarget(null); setScannerOpen(true); }}>
              <QrCode size={15} /> Scan Pickup QR
            </button>
            <button className="btn-secondary flex items-center gap-1.5" onClick={toggleSound} title="Toggle new-order alert chime">
              {sound ? <Volume2 size={15} /> : <VolumeX size={15} />} {sound ? "Sound on" : "Sound off"}
            </button>
            <button className="btn-secondary flex items-center gap-1.5" onClick={() => { loadOrders(); loadDashboard(); }}>
              <RefreshCw size={14} /> Refresh
            </button>
            <Link href="/vendor/orders" className="btn-secondary">Order Management <ArrowRight size={15} /></Link>
          </div>
        }
      >
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        {msg && <div className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">{msg}</div>}
        {data && !data.vendor?.is_approved && <div className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Your vendor account is pending admin approval. You can set up your menu, but students will see it after approval.</div>}

        {/* Live incoming orders */}
        <div className="mb-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-semibold text-ink">
              Incoming orders
              {newOrders.length > 0 && <span className="badge bg-brand text-white">{newOrders.length} new</span>}
            </h2>
            <span className="text-xs text-gray-400">Instant sync + 4s auto-refresh</span>
          </div>
          {newOrders.length > 0 ? (
            <div className="space-y-3">
              {newOrders.map(o => (
                <div key={o.id} className="card border-brand-200 p-4 ring-2 ring-brand/25 animate-pop">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="badge bg-brand text-white"><BellRing size={12} className="mr-1 animate-pulse" /> NEW ORDER</span>
                        <span className="font-mono text-sm font-semibold text-ink">{o.order_number || o.pickup_token}</span>
                        {o.group_order_id && <span className="badge bg-purple-50 text-purple-700">GroupBite</span>}
                        <span className="text-sm font-medium text-gray-800">· {o.student_name || "Student"}</span>
                        {o.student_phone && <span className="flex items-center gap-1 text-xs text-gray-500"><Phone size={12} /> {o.student_phone}</span>}
                      </div>
                      <div className="mt-2 rounded-lg bg-gray-50 p-2.5 text-sm text-gray-800 space-y-1">
                        {(o.items || []).map((i: any, idx: number) => (
                          <div key={idx} className="flex justify-between gap-4">
                            <span><span className="font-semibold text-ink">{i.quantity}×</span> {i.name}</span>
                            <span className="text-gray-500">{formatPaise(i.line_total_paise ?? i.unit_price_paise * i.quantity)}</span>
                          </div>
                        ))}
                      </div>
                      {o.notes && <div className="mt-2 rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800">Note: {o.notes}</div>}
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
                        <span className="flex items-center gap-1"><Clock size={12} /> Ordered {new Date(o.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                        <span>Pickup: {slotDisplay(o.pickup_slot)}</span>
                        <span>Token <span className="font-mono font-semibold text-brand">{o.pickup_token}</span></span>
                      </div>
                    </div>
                    <div className="flex flex-col items-start gap-2 lg:items-end shrink-0">
                      <div className="text-xl font-semibold text-ink">{formatPaise(o.total_paise)}</div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button disabled={busyId === o.id} className="btn-primary px-4 py-2" onClick={() => updateStatus(o.id, "preparing")}>
                          <ChefHat size={16} /> {busyId === o.id ? "Working..." : "Accept & start preparing"}
                        </button>
                        <button disabled={busyId === o.id} className="btn-secondary px-3 py-2" onClick={() => updateStatus(o.id, "accepted")}>
                          <CheckCircle2 size={15} /> Accept only
                        </button>
                        <button disabled={busyId === o.id} className="btn-secondary border-red-200 px-3 py-2 text-red-700" onClick={() => updateStatus(o.id, "rejected", "Reject this order? The student will NOT be charged.")}>
                          <XCircle size={15} /> Reject
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="card flex items-center gap-3 p-4 text-sm text-gray-500">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-brand"><BellRing size={17} /></span>
              No new orders right now. You&apos;ll get an alert + sound here the moment a student places an order.
            </div>
          )}
        </div>

        {/* In the kitchen */}
        {inKitchen.length > 0 && (
          <div className="mb-6 card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold text-ink">In progress in your kitchen ({inKitchen.length})</h2>
              <Link href="/vendor/orders" className="text-xs text-brand hover:underline">View all orders</Link>
            </div>
            <div className="space-y-3">
              {inKitchen.map(o => (
                <div key={o.id} className="flex flex-col gap-3 rounded-lg border border-gray-100 p-3.5 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`badge ${statusColor(o.status)}`}>{o.status}</span>
                      <span className="font-mono text-xs font-medium text-gray-600">{o.order_number || o.pickup_token}</span>
                      <span className="text-sm font-medium text-gray-900">{o.student_name}</span>
                      {o.student_phone && <span className="text-xs text-gray-500">· {o.student_phone}</span>}
                      <span className="text-sm font-semibold text-ink">· {formatPaise(o.total_paise)}</span>
                    </div>
                    <div className="mt-1 text-xs text-gray-600">{o.items?.map((i: any) => `${i.quantity}× ${i.name}`).join(", ")}</div>
                    <div className="mt-1 text-xs text-gray-400">Pickup: {slotDisplay(o.pickup_slot)} · Token <span className="font-mono font-semibold text-brand">{o.pickup_token}</span></div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {o.status === "accepted" && (
                      <button disabled={busyId === o.id} className="btn-primary px-3 py-1.5" onClick={() => updateStatus(o.id, "preparing")}><Flame size={14} /> Start preparing</button>
                    )}
                    {o.status === "preparing" && (
                      <button disabled={busyId === o.id} className="btn-primary px-3 py-1.5" onClick={() => updateStatus(o.id, "ready")}><CheckCircle2 size={14} /> Mark ready for pickup</button>
                    )}
                    {o.status === "ready" && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          className="btn-secondary px-3 py-1.5 text-xs"
                          onClick={() => { setScanTarget(o); setScannerOpen(true); }}
                        >
                          <QrCode size={14} /> Scan QR
                        </button>
                        <input
                          className="input w-36 py-1.5 text-xs font-mono"
                          placeholder="Pickup token"
                          value={token[o.id] || ""}
                          onChange={e => setToken(t => ({ ...t, [o.id]: e.target.value.toUpperCase() }))}
                        />
                        <button className="btn-primary px-3 py-1.5 text-xs" disabled={busyId === o.id || !(token[o.id] || "").trim()} onClick={() => verifyPickup(o.id)}>
                          <PackageCheck size={14} /> Verify
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[["Today orders", m?.today_orders], ["Active orders", m?.active_orders], ["Completed", m?.completed_orders], ["Revenue", m ? formatPaise(m.revenue_paise) : "-"]].map(([label, val]) => (
            <div key={String(label)} className="card p-5"><div className="text-sm text-gray-500">{label}</div><div className="mt-2 text-2xl font-semibold text-ink">{val ?? "-"}</div></div>
          ))}
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <div className="card p-5">
            <h2 className="font-semibold text-ink mb-4">Performance</h2>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between"><span className="text-gray-600">Total orders</span><span className="font-medium">{m?.total_orders ?? "-"}</span></div>
              <div className="flex justify-between"><span className="text-gray-600">Avg rating</span><span className="font-medium">{m?.avg_rating ?? "No ratings yet"}</span></div>
              <div className="flex justify-between"><span className="text-gray-600">Pending feedback</span><span className="font-medium">{m?.pending_feedback ?? "-"}</span></div>
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link href="/vendor/menu" className="btn-primary">Manage menu & photos</Link>
              <Link href="/vendor/analytics" className="btn-secondary">View analytics</Link>
            </div>
          </div>
          <div className="card p-5">
            <h2 className="font-semibold text-ink mb-4">Popular items</h2>
            <div className="space-y-2">
              {(data?.popular_items || []).map((it: any) => (<div key={it.name} className="flex justify-between text-sm border-b border-gray-50 py-2"><span>{it.name}</span><span className="text-gray-500">{it.quantity} sold</span></div>))}
              {(!data?.popular_items || data.popular_items.length === 0) && <div className="text-sm text-gray-500">No sales data yet.</div>}
            </div>
          </div>
        </div>
      <PickupQrScannerModal
        open={scannerOpen}
        targetOrder={scanTarget}
        onClose={() => { setScannerOpen(false); setScanTarget(null); }}
        onVerified={(ord) => {
          setMsg(`Pickup verified for ${ord.order_number || ord.pickup_token}.`);
          loadOrders();
          loadDashboard();
        }}
      />
      </AppShell>
    </RequireAuth>
  );
}
