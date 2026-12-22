"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { StarRating } from "@/components/StarRating";
import { useAuth } from "@/lib/auth";
import { apiFetch, formatPaise, statusColor } from "@/lib/api";

export default function ProfilePage() {
  const { user, updateProfile } = useAuth();
  const [tab, setTab] = useState<"account" | "orders" | "groups" | "feedback">("account");
  const [orders, setOrders] = useState<any[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [feedback, setFeedback] = useState<any[]>([]);
  const [openReceiptId, setOpenReceiptId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const [form, setForm] = useState({
    full_name: "",
    phone: "",
    institute_name: "",
    student_id_code: "",
    department: "",
    year_of_study: "",
    dietary_pref: "all",
    allergies: "",
    preferred_cuisines: "",
    notif_prefs: {
      order_alerts: true,
      menu_updates: true,
      poll_reminders: true,
      feedback_updates: true,
    },
  });

  useEffect(() => {
    if (!user) return;
    setForm({
      full_name: user.full_name || "",
      phone: user.phone || "",
      institute_name: user.institute_name || "",
      student_id_code: user.student_id_code || "",
      department: user.department || "",
      year_of_study: user.year_of_study || "",
      dietary_pref: user.dietary_pref || "all",
      allergies: user.allergies || "",
      preferred_cuisines: user.preferred_cuisines || "",
      notif_prefs: {
        order_alerts: user.notif_prefs?.order_alerts ?? true,
        menu_updates: user.notif_prefs?.menu_updates ?? true,
        poll_reminders: user.notif_prefs?.poll_reminders ?? true,
        feedback_updates: user.notif_prefs?.feedback_updates ?? true,
      },
    });
    if (user.role === "student") {
      apiFetch<any[]>("/orders").then(setOrders).catch(() => {});
      apiFetch<any[]>("/groups/mine").then(setGroups).catch(() => {});
      apiFetch<any[]>("/feedback/mine").then(setFeedback).catch(() => {});
    }
  }, [user]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setMsg(""); setSaving(true);
    try {
      await updateProfile(form);
      setMsg("Profile & preferences saved.");
    } catch (e: any) {
      setErr(e.message || "Could not update profile");
    } finally {
      setSaving(false);
    }
  };

  return (
    <RequireAuth>
      <AppShell title="Profile & Activity" subtitle="Manage your student details, dietary preferences, receipts, and FoodVoice history">
        {user?.role === "student" && (
          <div className="mb-5 flex flex-wrap gap-2">
            {(
              [
                ["account", "Account & Preferences"],
                ["orders", `Orders & Receipts (${orders.length})`],
                ["groups", `Group Orders (${groups.length})`],
                ["feedback", `Feedback History (${feedback.length})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                className={`rounded-full px-4 py-1.5 text-sm font-medium ${tab === k ? "bg-brand text-white" : "bg-white border border-gray-200 text-gray-700 hover:bg-brand-50"}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        {msg && <div className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">{msg}</div>}

        {tab === "account" && (
          <form onSubmit={save} className="max-w-3xl space-y-5">
            <div className="card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-ink">Personal &amp; academic details</h2>
                <span className="badge bg-brand-50 text-brand-700 capitalize">{user?.role}</span>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label">Full name</label>
                  <input className="input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required />
                </div>
                <div>
                  <label className="label">College email</label>
                  <input className="input bg-gray-50 text-gray-500" value={user?.email || ""} disabled />
                </div>
                <div>
                  <label className="label">Phone number</label>
                  <input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                </div>
                <div>
                  <label className="label">Institute name</label>
                  <input className="input" value={form.institute_name} onChange={(e) => setForm({ ...form, institute_name: e.target.value })} />
                </div>
                {user?.role === "student" && (
                  <>
                    <div>
                      <label className="label">Student ID</label>
                      <input className="input" value={form.student_id_code} onChange={(e) => setForm({ ...form, student_id_code: e.target.value })} placeholder="e.g. NIT2026001" />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="label">Department</label>
                        <input className="input" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} placeholder="CSE" />
                      </div>
                      <div>
                        <label className="label">Year</label>
                        <input className="input" value={form.year_of_study} onChange={(e) => setForm({ ...form, year_of_study: e.target.value })} placeholder="3rd Year" />
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            {user?.role === "student" && (
              <>
                <div className="card p-6 space-y-4">
                  <h2 className="font-semibold text-ink">Dietary preferences &amp; allergens</h2>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className="label">Preference</label>
                      <select className="input" value={form.dietary_pref} onChange={(e) => setForm({ ...form, dietary_pref: e.target.value })}>
                        <option value="all">Both Veg &amp; Non-veg</option>
                        <option value="veg">Vegetarian only</option>
                        <option value="non_veg">Non-vegetarian</option>
                      </select>
                    </div>
                    <div>
                      <label className="label">Allergies / restrictions</label>
                      <input className="input" value={form.allergies} onChange={(e) => setForm({ ...form, allergies: e.target.value })} placeholder="e.g. Peanuts, Dairy" />
                    </div>
                    <div>
                      <label className="label">Preferred cuisines</label>
                      <input className="input" value={form.preferred_cuisines} onChange={(e) => setForm({ ...form, preferred_cuisines: e.target.value })} placeholder="e.g. South Indian, Healthy" />
                    </div>
                  </div>
                </div>

                <div className="card p-6 space-y-3">
                  <h2 className="font-semibold text-ink">Privacy &amp; notification settings</h2>
                  <div className="grid gap-2 sm:grid-cols-2 text-sm text-gray-700">
                    {(
                      [
                        ["order_alerts", "Order status & ready alerts"],
                        ["menu_updates", "MenuFlex weekly updates"],
                        ["poll_reminders", "MenuVote poll reminders"],
                        ["feedback_updates", "FoodVoice vendor reply alerts"],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2.5 rounded-lg border border-gray-100 p-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.notif_prefs[key]}
                          onChange={(e) => setForm({ ...form, notif_prefs: { ...form.notif_prefs, [key]: e.target.checked } })}
                          className="accent-[#FC8019]"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </>
            )}

            <button type="submit" disabled={saving} className="btn-primary">{saving ? "Saving..." : "Save changes"}</button>

            <div className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
              <div className="font-medium mb-1">Cancellation policy</div>
              <p>If you cancel a placed or accepted order, a <strong>50% cancellation fee</strong> of the order value becomes due from your account. Orders cancelled or rejected by the vendor are never charged.</p>
            </div>
          </form>
        )}

        {tab === "orders" && (
          <div className="space-y-3 max-w-3xl">
            {orders.map((o) => {
              const open = openReceiptId === o.id;
              return (
                <div key={o.id} className="card p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-ink">{o.vendor_name} <span className="font-mono text-xs text-gray-500">· {o.order_number || o.pickup_token}</span></div>
                      <div className="text-xs text-gray-500">{new Date(o.created_at).toLocaleString()} · {formatPaise(o.total_paise)}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`badge ${statusColor(o.status)}`}>{o.status}</span>
                      <button type="button" onClick={() => setOpenReceiptId(open ? null : o.id)} className="btn-secondary px-3 py-1 text-xs">
                        {open ? "Hide receipt" : "View receipt"}
                      </button>
                      <Link href={`/orders/${o.id}`} className="btn-ghost px-2.5 py-1 text-xs text-brand">Track</Link>
                    </div>
                  </div>
                  {open && (
                    <div className="rounded-xl bg-gray-50 p-4 text-xs space-y-2 border border-gray-100">
                      <div className="flex justify-between font-semibold text-ink border-b border-gray-200 pb-1.5">
                        <span>Receipt · {o.order_number || o.id.slice(0, 8)}</span>
                        <span>Token: {o.pickup_token}</span>
                      </div>
                      {o.items?.map((it: any) => (
                        <div key={it.id} className="flex justify-between text-gray-700">
                          <span>{it.item_name} × {it.quantity}</span>
                          <span>{formatPaise(it.line_total_paise)}</span>
                        </div>
                      ))}
                      <div className="flex justify-between font-semibold text-ink border-t border-gray-200 pt-1.5">
                        <span>Total ({(o.payment_status || "pending").replace(/_/g, " ")})</span>
                        <span>{formatPaise(o.total_paise)}</span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {orders.length === 0 && <div className="card p-6 text-sm text-gray-500">No orders yet.</div>}
          </div>
        )}

        {tab === "groups" && (
          <div className="space-y-3 max-w-3xl">
            {groups.map((g) => (
              <Link key={g.id} href={`/groups/${g.id}`} className="block card p-4 hover:border-brand-200">
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-ink">{g.group_name || `Group ${g.invite_code}`}</div>
                  <span className={`badge ${statusColor(g.status)}`}>{g.status}</span>
                </div>
                <div className="text-xs text-gray-500 mt-1">{g.vendor_name} · Invite code <span className="font-mono text-brand">{g.invite_code}</span> · {g.member_count} member(s)</div>
              </Link>
            ))}
            {groups.length === 0 && <div className="card p-6 text-sm text-gray-500">No group orders yet.</div>}
          </div>
        )}

        {tab === "feedback" && (
          <div className="space-y-3 max-w-3xl">
            {feedback.map((f) => (
              <div key={f.id} className="card p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-ink">{f.vendor_name || "Campus feedback"} {f.order_number && <span className="font-mono text-xs text-brand">· {f.order_number}</span>}</div>
                    <div className="flex items-center gap-2 text-xs text-gray-500 mt-0.5"><StarRating value={f.rating_overall} readonly size={12} /> <span>{f.rating_overall}/5</span> · <span>{new Date(f.created_at).toLocaleDateString()}</span></div>
                  </div>
                  <span className={`badge ${statusColor(f.status)}`}>{f.status}</span>
                </div>
                {f.comment && <div className="text-sm text-gray-700">{f.comment}</div>}
                {f.vendor_response && <div className="rounded bg-brand-50 p-2 text-xs text-gray-700"><strong className="text-brand">Vendor reply:</strong> {f.vendor_response}</div>}
              </div>
            ))}
            {feedback.length === 0 && <div className="card p-6 text-sm text-gray-500">No feedback submitted yet.</div>}
          </div>
        )}
      </AppShell>
    </RequireAuth>
  );
}
