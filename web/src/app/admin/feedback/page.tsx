"use client";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { StarRating } from "@/components/StarRating";
import { apiFetch, assetUrl, statusColor } from "@/lib/api";

export default function AdminFeedbackPage() {
  const [items, setItems] = useState<any[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(() => apiFetch<any[]>("/admin/feedback").then(setItems).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const setStatus = async (id: string, status: string) => {
    setErr(""); setMsg("");
    try {
      await apiFetch(`/feedback/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status, admin_note: notes[id] || undefined }),
      });
      setMsg(`Feedback marked ${status}.`);
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <RequireAuth roles={["admin"]}>
      <AppShell title="FoodVoice Moderation" subtitle="Campus-wide order reviews, dish ratings, and escalation">
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        {msg && <div className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">{msg}</div>}
        <div className="space-y-3">
          {items.map((f) => (
            <div key={f.id} className="card p-4 space-y-3">
              <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{f.vendor_name || "Campus"}</span>
                    <span className="badge bg-gray-100 text-gray-700 capitalize">{f.category}</span>
                    {f.order_number && <span className="font-mono text-xs text-brand">Order {f.order_number}</span>}
                    <StarRating value={f.rating_overall} readonly size={14} />
                    <span className="text-xs font-semibold">{f.rating_overall}/5</span>
                  </div>
                  <div className="text-xs text-gray-400 mt-1">
                    {new Date(f.created_at).toLocaleString()} · {f.is_anonymous ? "anonymous" : f.student_name || "student"}
                  </div>
                </div>
                <span className={`badge ${statusColor(f.status)}`}>{f.status}</span>
              </div>

              {(f.pickup_experience || f.order_accuracy || f.would_recommend) && (
                <div className="flex flex-wrap gap-2 text-xs">
                  {f.pickup_experience && <span className="rounded-lg bg-blue-50 px-2.5 py-1 text-blue-800">Pickup: <strong>{f.pickup_experience}</strong></span>}
                  {f.order_accuracy && <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-emerald-800">Accuracy: <strong>{f.order_accuracy}</strong></span>}
                  {f.would_recommend && <span className="rounded-lg bg-amber-50 px-2.5 py-1 text-amber-800">Recommend: <strong>{f.would_recommend}</strong></span>}
                </div>
              )}

              {f.items?.length > 0 && (
                <div className="rounded-lg bg-gray-50 p-3 space-y-1.5 text-xs">
                  {f.items.map((it: any) => (
                    <div key={it.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-gray-800">
                        {it.quantity}× {it.item_name}
                        {it.would_reorder && <span className="ml-2 font-normal text-gray-500">· Reorder: {it.would_reorder}</span>}
                      </span>
                      <div className="flex items-center gap-2">
                        {it.tags?.map((t: string) => (
                          <span key={t} className="rounded-full bg-white border border-gray-200 px-2 py-0.5 text-[10px] text-gray-600">{t}</span>
                        ))}
                        <StarRating value={it.rating} readonly size={12} />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {f.comment && <div className="text-sm text-gray-700">{f.comment}</div>}
              {f.image_url && <img src={assetUrl(f.image_url)} alt="Student attachment" className="h-24 w-32 rounded-lg object-cover border border-gray-100" />}
              {f.vendor_response && (
                <div className="rounded bg-brand-50 p-2 text-xs text-gray-700">
                  <span className="font-semibold text-brand">Vendor response:</span> {f.vendor_response}
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  className="input flex-1"
                  placeholder="Optional admin moderation note..."
                  value={notes[f.id] ?? f.admin_note ?? ""}
                  onChange={(e) => setNotes((n) => ({ ...n, [f.id]: e.target.value }))}
                />
                <div className="flex items-center gap-2 flex-wrap">
                  <button className="btn-secondary" onClick={() => setStatus(f.id, "reviewed")}>Reviewed</button>
                  <button className="btn-secondary" onClick={() => setStatus(f.id, "resolved")}>Resolve</button>
                  <button className="btn-ghost text-red-600" onClick={() => setStatus(f.id, "escalated")}>Escalate</button>
                </div>
              </div>
            </div>
          ))}
          {items.length === 0 && <div className="card p-6 text-sm text-gray-500">No feedback yet.</div>}
        </div>
      </AppShell>
    </RequireAuth>
  );
}
