"use client";
import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { FoodImage } from "@/components/FoodImage";
import { StarRating } from "@/components/StarRating";
import { apiFetch, formatPaise } from "@/lib/api";
import { notifyOrdersChanged } from "@/lib/orderSound";
import { Star, Timer } from "lucide-react";

export default function VendorDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const vendorId = params.id;
  const [vendor, setVendor] = useState<any>(null);
  const [menu, setMenu] = useState<any[]>([]);
  const [slots, setSlots] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [vegOnly, setVegOnly] = useState(false);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [slotId, setSlotId] = useState("");
  const [notes, setNotes] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!vendorId) return;
    apiFetch<any>(`/vendors/${vendorId}`).then(setVendor).catch((e: any) => setErr(e.message));
    apiFetch<any[]>(`/vendors/${vendorId}/menu`).then(setMenu).catch((e: any) => setErr(e.message));
    apiFetch<any[]>(`/pickup-slots?vendor_id=${vendorId}`).then(setSlots).catch(() => {});
    apiFetch<any[]>(`/vendors/${vendorId}/reviews`).then(setReviews).catch(() => {});
  }, [vendorId]);

  const shownMenu = useMemo(() => (vegOnly ? menu.filter((m) => m.is_veg) : menu), [menu, vegOnly]);
  const cartItems = useMemo(() => menu.filter((m) => cart[m.id]).map((m) => ({ ...m, qty: cart[m.id], line: m.price_paise * cart[m.id] })), [menu, cart]);
  const total = cartItems.reduce((s, i) => s + i.line, 0);
  const add = (id: string) => setCart((c) => ({ ...c, [id]: (c[id] || 0) + 1 }));
  const dec = (id: string) => setCart((c) => { const n = { ...c }; if (!n[id]) return n; n[id]--; if (n[id] <= 0) delete n[id]; return n; });

  const placeOrder = async () => {
    setErr(""); setMsg(""); setLoading(true);
    try {
      const payload = { vendor_id: vendorId, pickup_slot_id: slotId || null, notes: notes || null, items: cartItems.map((i) => ({ menu_item_id: i.id, quantity: i.qty })) };
      const order = await apiFetch<any>("/orders", { method: "POST", body: JSON.stringify(payload) });
      notifyOrdersChanged();
      setMsg(`Order placed! Order #: ${order.order_number || "-"} · Pickup token: ${order.pickup_token}`);
      setCart({});
      setTimeout(() => router.push(`/orders/${order.id}`), 900);
    } catch (e: any) { setErr(e.message); }
    finally { setLoading(false); }
  };

  return (
    <RequireAuth roles={["student"]}>
      <AppShell title={vendor?.name || "Vendor menu"}>
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        {msg && <div className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">{msg}</div>}
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-4">
            <div className="card overflow-hidden">
              <div className="h-44 w-full bg-gray-100">
                <FoodImage src={vendor?.image_url} alt={vendor?.name || "Vendor"} fallbackText={vendor?.name || "V"} />
              </div>
              <div className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm text-gray-500">{vendor?.cuisine_type || "Campus vendor"}</div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="badge bg-brand-50 text-brand-700 gap-1"><Timer size={12} /> ~{vendor?.est_wait_mins ?? 5} mins ({vendor?.queue_status || "Fast"})</span>
                    {vendor?.avg_rating && (
                      <span className="badge bg-amber-50 text-amber-800 gap-1"><Star size={12} className="fill-amber-400 text-amber-400" /> {vendor.avg_rating} ({vendor.review_count} reviews)</span>
                    )}
                  </div>
                </div>
                <p className="mt-2 text-gray-700">{vendor?.description || "Browse menu and place a pickup order."}</p>
                <div className="mt-2 text-sm text-gray-500">{vendor?.opening_time ? `Hours: ${vendor.opening_time} - ${vendor.closing_time}` : ""}</div>
              </div>
            </div>

            <div className="card p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-semibold text-ink">Menu ({shownMenu.length})</h2>
                <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                  <input type="checkbox" checked={vegOnly} onChange={(e) => setVegOnly(e.target.checked)} className="accent-[#FC8019]" /> Veg only
                </label>
              </div>
              <div className="space-y-3">
                {shownMenu.map((item) => (
                  <div key={item.id} className="flex flex-col gap-3 rounded-lg border border-gray-100 p-3 sm:flex-row sm:items-center sm:gap-4">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="h-20 w-20 sm:w-24 shrink-0 overflow-hidden rounded-lg bg-gray-100">
                        <FoodImage src={item.image_url} alt={item.name} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-gray-900">
                          {item.name}{" "}
                          <span className={`ml-1.5 text-xs ${item.is_veg ? "text-green-600" : "text-red-600"}`}>{item.is_veg ? "● Veg" : "● Non-veg"}</span>
                        </div>
                        <div className="text-xs sm:text-sm text-gray-500 line-clamp-2">{item.description || item.category}</div>
                        <div className="text-sm font-semibold text-gray-900 mt-1">{formatPaise(item.price_paise)}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-gray-400">
                          <span>{item.is_available && item.stock_qty > 0 ? `In stock: ${item.stock_qty}` : "Unavailable"}</span>
                          {item.allergens && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-800">Allergens: {item.allergens}</span>}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                      {cart[item.id] ? (
                        <>
                          <button className="btn-secondary px-3 py-1.5" onClick={() => dec(item.id)}>-</button>
                          <span className="w-6 text-center text-sm font-medium">{cart[item.id]}</span>
                          <button className="btn-secondary px-3 py-1.5" onClick={() => add(item.id)} disabled={!item.is_available}>+</button>
                        </>
                      ) : (
                        <button className="btn-primary px-4 py-1.5" onClick={() => add(item.id)} disabled={!item.is_available || item.stock_qty <= 0}>Add</button>
                      )}
                    </div>
                  </div>
                ))}
                {shownMenu.length === 0 && <div className="text-sm text-gray-500">No menu items match this filter.</div>}
              </div>
            </div>

            {reviews.length > 0 && (
              <div className="card p-5 space-y-3">
                <h2 className="font-semibold text-ink">Student reviews ({reviews.length})</h2>
                {reviews.slice(0, 5).map((r) => (
                  <div key={r.id} className="rounded-lg border border-gray-100 p-3 text-sm space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <StarRating value={r.rating_overall} readonly size={13} />
                        <span className="font-medium text-ink">{r.reviewer}</span>
                      </div>
                      <span className="text-xs text-gray-400">{new Date(r.created_at).toLocaleDateString()}</span>
                    </div>
                    {r.items?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 text-xs">
                        {r.items.map((it: any, idx: number) => (
                          <span key={idx} className="rounded bg-gray-50 px-2 py-0.5 text-gray-700">{it.item_name}: {it.rating}★</span>
                        ))}
                      </div>
                    )}
                    {r.comment && <div className="text-gray-600 text-xs">{r.comment}</div>}
                    {r.vendor_response && <div className="rounded bg-brand-50 p-2 text-xs text-gray-700"><strong className="text-brand">Vendor reply:</strong> {r.vendor_response}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div id="cart" className="card p-5 h-fit lg:sticky lg:top-24">
            <h2 className="font-semibold text-ink">Your cart</h2>
            <div className="mt-4 space-y-2">
              {cartItems.map((i) => (
                <div key={i.id} className="flex justify-between text-sm">
                  <span className="text-gray-700">{i.name} x{i.qty}</span>
                  <span>{formatPaise(i.line)}</span>
                </div>
              ))}
              {cartItems.length === 0 && <div className="text-sm text-gray-500">Add items to start an order.</div>}
            </div>
            <div className="mt-4 border-t pt-3 flex justify-between font-medium"><span>Total</span><span>{formatPaise(total)}</span></div>
            <div className="mt-4">
              <label className="label">Pickup slot (optional)</label>
              <select className="input" value={slotId} onChange={(e) => setSlotId(e.target.value)}>
                <option value="">Select a slot</option>
                {slots.map((s) => <option key={s.id} value={s.id}>{s.slot_date} · {String(s.start_time).slice(0, 5)}–{String(s.end_time).slice(0, 5)} ({s.capacity - s.booked_count} left)</option>)}
              </select>
            </div>
            <div className="mt-3">
              <label className="label">Notes (optional)</label>
              <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="No onions, etc." />
            </div>
            <button className="btn-primary w-full mt-4" disabled={loading || cartItems.length === 0} onClick={placeOrder}>{loading ? "Placing order..." : "Place order"}</button>
            <div className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
              <strong>Cancellation policy:</strong> If you cancel after placing, a <strong>50% cancellation fee</strong> ({total > 0 ? formatPaise(Math.round(total * 0.5)) : "50% of order value"}) applies as per campus policy. Vendor rejections are never charged.
            </div>
          </div>
        </div>
        {cartItems.length > 0 && (
          <a
            href="#cart"
            className="fixed bottom-16 left-4 right-4 z-20 flex items-center justify-between rounded-xl bg-brand px-4 py-3 text-sm font-semibold text-white shadow-orange lg:hidden"
          >
            <span>{cartItems.reduce((s, i) => s + i.qty, 0)} item(s) · {formatPaise(total)}</span>
            <span>Review cart ↓</span>
          </a>
        )}
      </AppShell>
    </RequireAuth>
  );
}
