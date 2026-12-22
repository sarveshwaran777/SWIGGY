"use client";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { StarRating } from "@/components/StarRating";
import { API_BASE, apiFetch, formatPaise, getTokens, statusColor } from "@/lib/api";
import { notifyOrdersChanged, subscribeOrdersChanged } from "@/lib/orderSound";
import { AlertTriangle, MessageSquare, Star } from "lucide-react";

const steps = ["placed", "accepted", "preparing", "ready", "completed"];
const timeField: Record<string, string> = { placed: "created_at", accepted: "accepted_at", preparing: "preparing_at", ready: "ready_at", completed: "completed_at" };

export default function OrderDetailPage() {
  const params = useParams<{id:string}>();
  const [order, setOrder] = useState<any>(null);
  const [orderFeedback, setOrderFeedback] = useState<any>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    if (!params.id) return;
    apiFetch<any>(`/orders/${params.id}`).then((o) => {
      setOrder(o);
      if (o?.has_feedback) {
        apiFetch<any>(`/feedback/order/${params.id}`).then(setOrderFeedback).catch(() => {});
      }
    }).catch(e=>setErr(e.message));
  }, [params.id]);
  useEffect(() => {
    if (!params.id) return;
    load();
    const { access } = getTokens();
    if (access) {
      fetch(`${API_BASE}/orders/${params.id}/qr.svg`, { headers: { Authorization: `Bearer ${access}` } })
        .then((r) => (r.ok ? r.text() : ""))
        .then((svg) => { if (svg) setQrDataUrl(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`); })
        .catch(() => {});
    }
    const t = setInterval(load, 5000);
    const unsub = subscribeOrdersChanged(load);
    return () => { clearInterval(t); unsub(); };
  }, [params.id, load]);

  const cancel = async () => {
    if (!order) return;
    const fee = Math.round(order.total_paise * 0.5);
    const ok = confirm(`Cancel this order?\n\nAs per campus policy, cancelling a placed order carries a 50% cancellation fee of ${formatPaise(fee)} (50% of ${formatPaise(order.total_paise)}).\n\nThis amount will be due from your account. Do you want to continue?`);
    if (!ok) return;
    setErr(""); setMsg(""); setBusy(true);
    try {
      await apiFetch(`/orders/${params.id}/status`, {method:"PATCH", body: JSON.stringify({status:"cancelled"})});
      setMsg("Order cancelled. A 50% cancellation fee has been recorded against this order.");
      notifyOrdersChanged();
      load();
    } catch(e:any){ setErr(e.message); }
    finally { setBusy(false); }
  };

  const canCancel = order && ["placed", "accepted"].includes(order.status);
  const feePreview = order ? Math.round(order.total_paise * 0.5) : 0;

  return (
    <RequireAuth roles={["student"]}>
      <AppShell title="Order Tracking">
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        {msg && <div className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">{msg}</div>}
        {order && (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-4">
              <div className="card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-sm text-gray-500">{order.order_number || "Order"} · Pickup token</div>
                    <div className="text-3xl font-semibold tracking-wider text-ink font-mono">{order.pickup_token}</div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className={`badge ${statusColor(order.status)}`}>{order.status}</span>
                    <span className={`badge ${statusColor(order.payment_status || "pending")}`}>{order.payment_status === "cancellation_fee_due" ? "50% fee due" : (order.payment_status || "pending").replace("_", " ")}</span>
                  </div>
                </div>

                {["cancelled", "rejected"].includes(order.status) ? (
                  <div className="mt-5 rounded-lg bg-red-50 p-4 text-sm text-red-800">
                    <div className="font-medium">Order {order.status}{order.cancelled_by ? ` by ${order.cancelled_by}` : ""}</div>
                    {order.cancellation_fee_paise > 0 ? (
                      <div className="mt-1">Cancellation fee (50% of order value): <strong>{formatPaise(order.cancellation_fee_paise)}</strong> — this amount is due from your account as per campus cancellation policy.</div>
                    ) : (
                      <div className="mt-1">No cancellation fee applies to this order.</div>
                    )}
                    {order.cancelled_at && <div className="mt-1 text-xs text-red-700">Cancelled at {new Date(order.cancelled_at).toLocaleString()}</div>}
                  </div>
                ) : (
                  <div className="mt-6">
                    <div className="flex items-start">
                      {steps.map((s, idx) => {
                        const cur = steps.indexOf(order.status);
                        const active = cur >= idx;
                        return (
                          <div key={s} className="flex-1 min-w-0 flex items-center last:flex-none">
                            <div className="flex flex-col items-center min-w-0">
                              <div className={`flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full text-[11px] sm:text-xs font-semibold ${active ? "bg-brand text-white" : "bg-gray-100 text-gray-400"}`}>{idx + 1}</div>
                              <div className={`mt-1 text-[10px] sm:text-[11px] capitalize truncate max-w-[54px] sm:max-w-none ${active ? "text-ink font-medium" : "text-gray-400"}`}>{s}</div>
                              {active && order[timeField[s]] && <div className="hidden sm:block text-[10px] text-gray-400">{new Date(order[timeField[s]]).toLocaleTimeString([], {hour:"2-digit", minute:"2-digit"})}</div>}
                            </div>
                            {idx < steps.length - 1 && <div className={`mx-1 mt-3.5 sm:mt-4 h-0.5 flex-1 ${cur > idx ? "bg-brand" : "bg-gray-200"}`} />}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="card p-5">
                <h3 className="font-medium text-ink mb-2">Items</h3>
                <div className="space-y-2">
                  {order.items?.map((i:any) => (
                    <div key={i.id} className="flex justify-between text-sm border-b border-gray-50 py-2">
                      <span>{i.item_name} <span className="text-gray-400">x{i.quantity}</span></span><span>{formatPaise(i.line_total_paise)}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex justify-between font-semibold"><span>Order total</span><span>{formatPaise(order.total_paise)}</span></div>
                {order.cancellation_fee_paise > 0 && <div className="mt-1 flex justify-between text-sm text-red-600"><span>Cancellation fee (50%)</span><span>{formatPaise(order.cancellation_fee_paise)}</span></div>}
              </div>

              {["completed", "ready"].includes(order.status) && (
                order.has_feedback && orderFeedback ? (
                  <div className="card p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-ink flex items-center gap-2"><Star size={16} className="fill-amber-400 text-amber-400" /> Your review for this order</h3>
                      <span className={`badge ${statusColor(orderFeedback.status)}`}>{orderFeedback.status}</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                      <StarRating value={orderFeedback.rating_overall} readonly size={16} />
                      <span className="font-medium text-ink">{orderFeedback.rating_overall}/5</span>
                    </div>
                    {(orderFeedback.pickup_experience || orderFeedback.order_accuracy || orderFeedback.would_recommend) && (
                      <div className="flex flex-wrap gap-2 text-xs">
                        {orderFeedback.pickup_experience && <span className="rounded-lg bg-gray-50 border border-gray-100 px-2.5 py-1">Pickup: <strong>{orderFeedback.pickup_experience}</strong></span>}
                        {orderFeedback.order_accuracy && <span className="rounded-lg bg-gray-50 border border-gray-100 px-2.5 py-1">Accuracy: <strong>{orderFeedback.order_accuracy}</strong></span>}
                        {orderFeedback.would_recommend && <span className="rounded-lg bg-gray-50 border border-gray-100 px-2.5 py-1">Recommend: <strong>{orderFeedback.would_recommend}</strong></span>}
                      </div>
                    )}
                    {orderFeedback.items?.length > 0 && (
                      <div className="space-y-1.5 rounded-lg bg-gray-50 p-3 text-xs">
                        {orderFeedback.items.map((it: any) => (
                          <div key={it.id} className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium text-gray-800">{it.quantity}× {it.item_name}</span>
                            <div className="flex items-center gap-2">
                              {it.tags?.map((t: string) => <span key={t} className="rounded-full bg-white border border-gray-200 px-2 py-0.5 text-[10px]">{t}</span>)}
                              <StarRating value={it.rating} readonly size={12} />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {orderFeedback.comment && <div className="text-sm text-gray-700">{orderFeedback.comment}</div>}
                    {orderFeedback.vendor_response && (
                      <div className="rounded-lg bg-brand-50 p-3 text-sm text-gray-700">
                        <span className="font-semibold text-brand">Vendor reply:</span> {orderFeedback.vendor_response}
                      </div>
                    )}
                  </div>
                ) : !order.has_feedback ? (
                  <div className="card border-brand-200 bg-brand-50/40 p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="font-semibold text-ink flex items-center gap-2"><MessageSquare size={16} className="text-brand" /> How was your order from {order.vendor_name || "this vendor"}?</div>
                      <div className="mt-1 text-xs text-gray-600">Rate {order.items?.map((i: any) => i.item_name).join(", ")} so your canteen gets direct dish feedback.</div>
                    </div>
                    <Link href={`/feedback?orderId=${order.id}`} className="btn-primary shrink-0">Rate your order</Link>
                  </div>
                ) : null
              )}
            </div>

            <div className="card p-5 h-fit space-y-3">
              {qrDataUrl && !["cancelled", "rejected"].includes(order.status) && (
                <div className="rounded-xl border border-brand-100 bg-brand-50/40 p-3 text-center">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-brand">CampusPass Pickup QR</div>
                  <img src={qrDataUrl} alt="Pickup QR code" className="mx-auto my-2 h-32 w-32 rounded-lg bg-white p-1.5" />
                  <div className="font-mono text-xs text-gray-600">{order.pickup_token}</div>
                  <a
                    href={qrDataUrl}
                    download={`campuspass-${order.pickup_token}.svg`}
                    className="mt-1.5 inline-block text-[11px] font-medium text-brand hover:underline"
                  >
                    Download QR
                  </a>
                </div>
              )}
              <div>
                <div className="text-sm text-gray-500">Vendor</div>
                <div className="font-medium text-ink">{order.vendor_name || "Campus vendor"}</div>
              </div>
              {order.pickup_slot && (
                <div>
                  <div className="text-sm text-gray-500">Pickup slot</div>
                  <div className="text-sm">{order.pickup_slot.slot_date} · {order.pickup_slot.start_time}–{order.pickup_slot.end_time}</div>
                </div>
              )}
              <div>
                <div className="text-sm text-gray-500">Placed</div>
                <div className="text-sm">{new Date(order.created_at).toLocaleString()}</div>
              </div>
              {order.notes && <div><div className="text-sm text-gray-500">Notes</div><div className="text-sm">{order.notes}</div></div>}
              <div>
                <div className="text-sm text-gray-500">Payment</div>
                <div className="text-sm">Pay at pickup · {(order.payment_status || "pending").replace(/_/g, " ")}</div>
              </div>
              <div className="pt-2 space-y-2">
                <button className="btn-secondary w-full" onClick={load}>Refresh status</button>
                {canCancel && (
                  <button className="btn-ghost w-full text-red-600 hover:bg-red-50" disabled={busy} onClick={cancel}>{busy ? "Cancelling..." : "Cancel order"}</button>
                )}
                {canCancel && (
                  <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800 flex gap-2">
                    <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                    <span>Cancelling now will incur a <strong>50% fee</strong> of {formatPaise(feePreview)}. Vendor cancellations are free.</span>
                  </div>
                )}
              </div>
              <p className="text-xs text-gray-500">Show this token at the pickup counter when your order is ready. Status refreshes automatically every 5 seconds.</p>
              <Link href="/orders" className="block text-center text-sm text-brand hover:underline">← Back to orders</Link>
            </div>
          </div>
        )}
      </AppShell>
    </RequireAuth>
  );
}
