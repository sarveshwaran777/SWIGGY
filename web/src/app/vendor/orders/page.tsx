"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { PickupQrScannerModal } from "@/components/PickupQrScannerModal";
import { apiFetch, formatPaise, statusColor } from "@/lib/api";
import { notifyOrdersChanged, playNewOrderSound, setSoundEnabled, soundEnabled, subscribeOrdersChanged } from "@/lib/orderSound";
import { RefreshCw, Clock, Phone, CheckCircle2, XCircle, ChefHat, PackageCheck, Flame, Volume2, VolumeX, BellRing, Search, QrCode } from "lucide-react";

const FILTERS = [
  { key: "active", label: "Active" },
  { key: "placed", label: "New" },
  { key: "accepted", label: "Accepted" },
  { key: "preparing", label: "Preparing" },
  { key: "ready", label: "Ready" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
  { key: "all", label: "All" },
];

const STATUS_ORDER: Record<string, number> = { placed: 0, accepted: 1, preparing: 2, ready: 3, completed: 4, cancelled: 5, rejected: 5 };

function slotLabel(order: any, slots: any[]) {
  if (order.pickup_slot) {
    return `${order.pickup_slot.slot_date} · ${order.pickup_slot.start_time}–${order.pickup_slot.end_time}`;
  }
  if (!order.pickup_slot_id) return "No pickup slot selected";
  const s = slots.find((x) => x.id === order.pickup_slot_id);
  if (!s) return "Pickup slot";
  return `${s.slot_date} · ${String(s.start_time).slice(0, 5)}–${String(s.end_time).slice(0, 5)}`;
}

export default function VendorOrdersPage() {
  const [orders, setOrders] = useState<any[]>([]);
  const [slots, setSlots] = useState<any[]>([]);
  const [filter, setFilter] = useState("active");
  const [query, setQuery] = useState("");
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [token, setToken] = useState<Record<string, string>>({});
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [sound, setSound] = useState(true);
  const [freshIds, setFreshIds] = useState<Set<string>>(new Set());
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanTarget, setScanTarget] = useState<any | null>(null);
  const knownPlaced = useRef<Set<string> | null>(null);

  useEffect(() => {
    setSound(soundEnabled());
    if (typeof window !== "undefined") {
      const id = new URLSearchParams(window.location.search).get("order");
      if (id) {
        setHighlightId(id);
        setFilter("all");
      }
    }
  }, []);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [o, s] = await Promise.all([
        apiFetch<any[]>("/vendor/orders"),
        apiFetch<any[]>("/vendor/pickup-slots").catch(() => []),
      ]);
      const placedNow = o.filter((x: any) => x.status === "placed").map((x: any) => x.id);
      if (knownPlaced.current) {
        const fresh = placedNow.filter((id: string) => !knownPlaced.current!.has(id));
        if (fresh.length > 0) {
          setFreshIds(prev => new Set([...Array.from(prev), ...fresh]));
        }
      }
      knownPlaced.current = new Set(placedNow);
      setOrders(o);
      setSlots(s);
      setUpdatedAt(new Date());
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(() => load(true), 4000);
    const unsub = subscribeOrdersChanged(() => load(true));
    return () => { clearInterval(t); unsub(); };
  }, [load]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { active: 0 };
    for (const o of orders) {
      c[o.status] = (c[o.status] || 0) + 1;
      if (["placed", "accepted", "preparing", "ready"].includes(o.status)) c.active++;
    }
    return c;
  }, [orders]);

  const revenueToday = useMemo(() => {
    const today = new Date().toDateString();
    return orders
      .filter(o => o.status === "completed" && new Date(o.completed_at || o.created_at).toDateString() === today)
      .reduce((s, o) => s + o.total_paise, 0);
  }, [orders]);

  const visible = useMemo(() => {
    let list = orders;
    if (filter === "active") list = orders.filter(o => ["placed", "accepted", "preparing", "ready"].includes(o.status));
    else if (filter !== "all") list = orders.filter(o => o.status === filter);
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(o =>
        (o.order_number || "").toLowerCase().includes(q) ||
        (o.pickup_token || "").toLowerCase().includes(q) ||
        (o.student_name || "").toLowerCase().includes(q) ||
        (o.items || []).some((i: any) => (i.name || "").toLowerCase().includes(q))
      );
    }
    return [...list].sort((a, b) => {
      const d = (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9);
      return d !== 0 ? d : new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [orders, filter, query]);

  const clearFresh = (id: string) => setFreshIds(prev => { const n = new Set(prev); n.delete(id); return n; });

  const sendStatus = async (id: string, status: string) => {
    setErr(""); setMsg(""); setBusyId(id);
    try {
      await apiFetch(`/orders/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
      const label = status === "preparing" ? "accepted & moved to Preparing" : `marked ${status}`;
      setMsg(`Order ${label}.`);
      clearFresh(id);
      await load(true);
      notifyOrdersChanged();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const cancelOrder = async (id: string, status: "rejected" | "cancelled") => {
    if (!confirm(`Confirm: ${status} this order? The student will NOT be charged.`)) return;
    await sendStatus(id, status);
  };

  const verify = async (id: string) => {
    setErr(""); setMsg(""); setBusyId(id);
    try {
      await apiFetch(`/orders/${id}/verify-pickup`, { method: "POST", body: JSON.stringify({ token: (token[id] || "").trim() }) });
      setToken(t => ({ ...t, [id]: "" }));
      setMsg("Pickup verified — order completed.");
      await load(true);
      notifyOrdersChanged();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const toggleSound = () => {
    const next = !sound;
    setSound(next);
    setSoundEnabled(next);
    if (next) playNewOrderSound(true);
  };

  return (
    <RequireAuth roles={["vendor"]}>
      <AppShell title="Order Management" action={
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-primary flex items-center gap-1.5" onClick={() => { setScanTarget(null); setScannerOpen(true); }}>
            <QrCode size={15} /> Scan Pickup QR
          </button>
          <button className="btn-secondary flex items-center gap-1.5" onClick={toggleSound} title="Toggle new-order alert sound">
            {sound ? <Volume2 size={15} /> : <VolumeX size={15} />} {sound ? "Sound on" : "Sound off"}
          </button>
          <button className="btn-secondary flex items-center gap-2" onClick={() => load(true)}><RefreshCw size={14} /> Refresh</button>
        </div>
      }>
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        {msg && <div className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">{msg}</div>}

        {(counts.placed || 0) > 0 && (
          <div className="mb-5 flex flex-col gap-3 rounded-xl bg-gradient-to-r from-brand to-[#FF9A4D] p-4 text-white shadow-orange sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20"><BellRing size={20} className="animate-pulse" /></span>
              <div>
                <div className="font-semibold">{counts.placed} new order{counts.placed > 1 ? "s" : ""} waiting for your acceptance</div>
                <div className="text-sm text-white/90">Accept and start preparing so the student knows you received it.</div>
              </div>
            </div>
            <button onClick={() => setFilter("placed")} className="btn bg-white px-4 py-2 font-semibold text-brand-700 hover:bg-brand-50">Show new orders</button>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-5">
          <div className="card p-4"><div className="text-xs uppercase tracking-wide text-gray-500">Active orders</div><div className="mt-1 text-2xl font-semibold text-ink">{counts.active || 0}</div></div>
          <div className="card p-4"><div className="text-xs uppercase tracking-wide text-gray-500">New (needs action)</div><div className="mt-1 text-2xl font-semibold text-brand">{counts.placed || 0}</div></div>
          <div className="card p-4"><div className="text-xs uppercase tracking-wide text-gray-500">Preparing / Ready</div><div className="mt-1 text-2xl font-semibold text-amber-600">{(counts.preparing || 0) + (counts.ready || 0)}</div></div>
          <div className="card p-4"><div className="text-xs uppercase tracking-wide text-gray-500">Completed revenue today</div><div className="mt-1 text-2xl font-semibold text-green-700">{formatPaise(revenueToday)}</div></div>
        </div>

        <div className="flex flex-wrap items-center gap-2 mb-4">
          {FILTERS.map(f => (
            <button key={f.key} onClick={() => setFilter(f.key)} className={`rounded-full px-3 py-1.5 text-sm ${filter === f.key ? "bg-brand text-white shadow-sm" : "bg-white border border-gray-200 text-gray-700 hover:bg-brand-50"}`}>
              {f.label}{f.key !== "all" && <span className="ml-1 opacity-70">({counts[f.key] || 0})</span>}
            </button>
          ))}
          <div className="relative w-full sm:w-auto sm:ml-auto sm:min-w-[220px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              className="input py-1.5 pl-8 text-sm"
              placeholder="Search order, token, student..."
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
          </div>
          {updatedAt && <span className="text-xs text-gray-400">Live · updated {updatedAt.toLocaleTimeString()}</span>}
        </div>

        {loading ? <div className="card p-8 text-sm text-gray-500">Loading orders...</div> : (
          <div className="space-y-3">
            {visible.map(o => {
              const isFresh = freshIds.has(o.id) && o.status === "placed";
              const isHighlighted = highlightId === o.id;
              return (
                <div
                  key={o.id}
                  className={`card p-4 ${isFresh ? "border-brand-300 ring-2 ring-brand/30 alert-ring" : o.status === "placed" ? "border-brand-200 ring-1 ring-brand/20" : isHighlighted ? "ring-2 ring-brand/40" : ""}`}
                >
                  <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        {o.status === "placed" && <span className={`badge bg-brand text-white ${isFresh ? "animate-pulse" : ""}`}><BellRing size={12} className="mr-1" /> NEW</span>}
                        {o.group_order_id && <span className="badge bg-purple-50 text-purple-700">GroupBite</span>}
                        <span className="font-mono text-sm font-semibold text-ink">{o.order_number || o.pickup_token}</span>
                        <span className={`badge ${statusColor(o.status)}`}>{o.status}</span>
                        <span className={`badge ${statusColor(o.payment_status || "pending")}`}>{o.payment_status === "cancellation_fee_due" ? "50% fee due" : (o.payment_status || "pending").replace(/_/g, " ")}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-600">
                        <span className="font-medium text-gray-900">{o.student_name || "Student"}</span>
                        {o.student_phone && <span className="flex items-center gap-1"><Phone size={13} /> {o.student_phone}</span>}
                        <span className="flex items-center gap-1"><Clock size={13} /> {new Date(o.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                      </div>
                      <div className="text-xs text-gray-500 mt-1">Pickup: {slotLabel(o, slots)} · Token <span className="font-mono font-semibold text-brand">{o.pickup_token}</span></div>
                      {o.notes && <div className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Note: {o.notes}</div>}
                    </div>
                    <div className="text-left md:text-right">
                      <div className="text-lg font-semibold text-ink">{formatPaise(o.total_paise)}</div>
                      {o.cancellation_fee_paise > 0 && <div className="text-xs text-red-600">Cancellation fee (50%): {formatPaise(o.cancellation_fee_paise)}</div>}
                    </div>
                  </div>

                  <div className="mt-3 rounded-lg border border-gray-100 bg-gray-50/60 p-3">
                    {(o.items || []).map((i: any, idx: number) => (
                      <div key={idx} className="flex justify-between text-sm py-0.5">
                        <span className="text-gray-800"><span className="font-semibold text-ink">{i.quantity}×</span> {i.name}</span>
                        <span className="text-gray-600">{formatPaise(i.line_total_paise ?? i.unit_price_paise * i.quantity)}</span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {o.status === "placed" && (
                      <>
                        <button disabled={busyId === o.id} className="btn-primary px-4 py-2" onClick={() => sendStatus(o.id, "preparing")}>
                          <ChefHat size={16} /> {busyId === o.id ? "Working..." : "Accept & start preparing"}
                        </button>
                        <button disabled={busyId === o.id} className="btn-secondary px-3 py-2" onClick={() => sendStatus(o.id, "accepted")}>
                          <CheckCircle2 size={15} /> Accept only
                        </button>
                        <button disabled={busyId === o.id} className="btn-secondary border-red-200 px-3 py-2 text-red-700" onClick={() => cancelOrder(o.id, "rejected")}>
                          <XCircle size={15} /> Reject
                        </button>
                      </>
                    )}
                    {o.status === "accepted" && (
                      <>
                        <button disabled={busyId === o.id} className="btn-primary px-4 py-2" onClick={() => sendStatus(o.id, "preparing")}><Flame size={15} /> Start preparing</button>
                        <button disabled={busyId === o.id} className="btn-secondary border-red-200 px-3 py-2 text-red-700" onClick={() => cancelOrder(o.id, "cancelled")}><XCircle size={15} /> Cancel</button>
                      </>
                    )}
                    {o.status === "preparing" && (
                      <>
                        <button disabled={busyId === o.id} className="btn-primary px-4 py-2" onClick={() => sendStatus(o.id, "ready")}><CheckCircle2 size={15} /> Mark ready for pickup</button>
                        <button disabled={busyId === o.id} className="btn-secondary border-red-200 px-3 py-2 text-red-700" onClick={() => cancelOrder(o.id, "cancelled")}><XCircle size={15} /> Cancel</button>
                      </>
                    )}
                    {o.status === "ready" && (
                      <div className="flex flex-1 flex-wrap items-center gap-2 sm:max-w-xl">
                        <button
                          type="button"
                          className="btn-secondary px-3 py-2 text-sm"
                          onClick={() => { setScanTarget(o); setScannerOpen(true); }}
                        >
                          <QrCode size={15} /> Scan QR
                        </button>
                        <input className="input flex-1 min-w-[150px]" placeholder="Or enter pickup token" value={token[o.id] || ""} onChange={e => setToken(t => ({ ...t, [o.id]: e.target.value.toUpperCase() }))} />
                        <button className="btn-primary px-4 py-2" disabled={busyId === o.id || !(token[o.id] || "").trim()} onClick={() => verify(o.id)}><PackageCheck size={15} /> {busyId === o.id ? "Verifying..." : "Verify pickup"}</button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {visible.length === 0 && (
              <div className="card p-8 text-center text-sm text-gray-500">
                {filter === "active" ? "No active orders right now. New orders will pop up here automatically with a sound." : "No orders match this view."}
              </div>
            )}
          </div>
        )}
      <PickupQrScannerModal
        open={scannerOpen}
        targetOrder={scanTarget}
        onClose={() => { setScannerOpen(false); setScanTarget(null); }}
        onVerified={(ord) => {
          setMsg(`QR verified — order ${ord.order_number || ord.pickup_token} completed.`);
          load(true);
        }}
      />
      </AppShell>
    </RequireAuth>
  );
}
