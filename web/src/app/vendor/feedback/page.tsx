"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { StarRating } from "@/components/StarRating";
import { apiFetch, assetUrl, statusColor } from "@/lib/api";
import { UtensilsCrossed } from "lucide-react";

const FILTERS = ["all", "pending", "reviewed", "resolved"];

export default function VendorFeedbackPage() {
  const [items, setItems] = useState<any[]>([]);
  const [dishes, setDishes] = useState<any[]>([]);
  const [filter, setFilter] = useState("all");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [reply, setReply] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const [fb, ds] = await Promise.all([
        apiFetch<any[]>("/feedback"),
        apiFetch<any[]>("/feedback/dish-summary").catch(() => []),
      ]);
      setItems(fb);
      setDishes(ds);
    } catch (e: any) {
      setErr(e.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(
    () => (filter === "all" ? items : items.filter((f) => f.status === filter)),
    [items, filter]
  );

  const update = async (id: string, status: string) => {
    setErr(""); setMsg("");
    try {
      await apiFetch(`/feedback/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status, vendor_response: reply[id] || undefined }),
      });
      setMsg(`Feedback marked ${status}.`);
      await load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <RequireAuth roles={["vendor"]}>
      <AppShell title="FoodVoice Feedback" subtitle="Order-linked and per-dish ratings from your students">
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        {msg && <div className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">{msg}</div>}

        {dishes.length > 0 && (
          <div className="mb-6 card p-5">
            <h2 className="font-semibold text-ink mb-3">Dish-by-dish rating summary</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {dishes.map((d) => (
                <div key={d.menu_item_id || d.item_name} className="flex items-start gap-3 rounded-xl border border-gray-100 p-3">
                  <div className="h-12 w-14 shrink-0 overflow-hidden rounded-lg bg-gray-100">
                    {d.image_url ? (
                      <img src={assetUrl(d.image_url)} alt={d.item_name} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-gray-400">
                        <UtensilsCrossed size={15} />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-ink text-sm truncate">{d.item_name}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-xs text-gray-600">
                      <StarRating value={Math.round(d.avg_rating)} readonly size={12} />
                      <span className="font-semibold text-ink">{d.avg_rating}</span>
                      <span className="text-gray-400">({d.review_count})</span>
                    </div>
                    {d.top_tags?.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {d.top_tags.map((t: string) => (
                          <span key={t} className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] text-brand-700">{t}</span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mb-4 flex flex-wrap gap-2">
          {FILTERS.map((s) => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`rounded-full px-3.5 py-1.5 text-sm capitalize ${filter === s ? "bg-brand text-white" : "bg-white border border-gray-200 text-gray-700 hover:bg-brand-50"}`}
            >
              {s} ({s === "all" ? items.length : items.filter((i) => i.status === s).length})
            </button>
          ))}
        </div>

        <div className="space-y-3">
          {visible.map((f) => {
            const dims = [
              ["Taste", f.rating_taste],
              ["Freshness", f.rating_freshness],
              ["Hygiene", f.rating_hygiene],
              ["Quantity", f.rating_quantity],
              ["Price", f.rating_price],
            ].filter(([, v]) => typeof v === "number");

            return (
              <div key={f.id} className="card p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StarRating value={f.rating_overall} readonly size={15} />
                      <span className="font-semibold text-ink text-sm">{f.rating_overall}/5</span>
                      <span className="badge bg-gray-100 text-gray-700 capitalize">{f.category}</span>
                      {f.order_number && (
                        <span className="font-mono text-xs font-medium text-brand">Order {f.order_number}</span>
                      )}
                      <span className="text-xs text-gray-500">
                        · {f.is_anonymous ? "Anonymous student" : f.student_name || "Student"}
                      </span>
                    </div>
                    <div className="text-xs text-gray-400 mt-1">{new Date(f.created_at).toLocaleString()}</div>
                  </div>
                  <span className={`badge ${statusColor(f.status)}`}>{f.status}</span>
                </div>

                {dims.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {dims.map(([label, val]) => (
                      <span key={String(label)} className="rounded-lg bg-gray-50 px-2.5 py-1 text-xs text-gray-700 border border-gray-100">
                        {label}: <strong>{val}/5</strong>
                      </span>
                    ))}
                    {f.pickup_experience && (
                      <span className="rounded-lg bg-blue-50 px-2.5 py-1 text-xs text-blue-800 border border-blue-100">
                        Pickup: <strong>{f.pickup_experience}</strong>
                      </span>
                    )}
                    {f.order_accuracy && (
                      <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs text-emerald-800 border border-emerald-100">
                        Accuracy: <strong>{f.order_accuracy}</strong>
                      </span>
                    )}
                    {f.would_recommend && (
                      <span className="rounded-lg bg-amber-50 px-2.5 py-1 text-xs text-amber-800 border border-amber-100">
                        Recommend: <strong>{f.would_recommend}</strong>
                      </span>
                    )}
                  </div>
                )}

                {f.items?.length > 0 && (
                  <div className="rounded-xl border border-gray-100 bg-gray-50/70 p-3 space-y-2">
                    <div className="text-xs font-medium text-gray-500">Ordered items reviewed</div>
                    {f.items.map((it: any) => (
                      <div key={it.id} className="flex flex-col gap-1 border-b border-gray-100 pb-2 last:border-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-sm font-medium text-ink">
                            {it.quantity}× {it.item_name}
                            {it.would_reorder && (
                              <span className="ml-2 text-xs font-normal text-gray-500">· Reorder: {it.would_reorder}</span>
                            )}
                          </div>
                          {it.tags?.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {it.tags.map((t: string) => (
                                <span key={t} className="rounded-full bg-white border border-gray-200 px-2 py-0.5 text-[10px] text-gray-600">{t}</span>
                              ))}
                            </div>
                          )}
                          {it.comment && <div className="mt-1 text-xs text-gray-600 italic">&ldquo;{it.comment}&rdquo;</div>}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <StarRating value={it.rating} readonly size={13} />
                          <span className="text-xs font-semibold text-gray-700">{it.rating}/5</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {f.comment && <div className="text-sm text-gray-700">{f.comment}</div>}
                {f.image_url && <img src={assetUrl(f.image_url)} alt="Student attachment" className="h-24 w-32 rounded-lg object-cover border border-gray-100" />}
                {f.vendor_response && (
                  <div className="rounded-lg bg-brand-50 p-2.5 text-sm text-gray-700">
                    <span className="font-semibold text-brand">Your response:</span> {f.vendor_response}
                  </div>
                )}

                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    className="input"
                    placeholder="Write a response to the student..."
                    value={reply[f.id] || ""}
                    onChange={(e) => setReply((r) => ({ ...r, [f.id]: e.target.value }))}
                  />
                  <button className="btn-secondary shrink-0" onClick={() => update(f.id, "reviewed")}>Mark reviewed</button>
                  <button className="btn-primary shrink-0" onClick={() => update(f.id, "resolved")}>Resolve</button>
                </div>
              </div>
            );
          })}
          {visible.length === 0 && <div className="card p-6 text-sm text-gray-500">No feedback in this view.</div>}
        </div>
      </AppShell>
    </RequireAuth>
  );
}
