"use client";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { apiFetch, formatPaise, statusColor } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { notifyOrdersChanged } from "@/lib/orderSound";
import { Copy, LogOut } from "lucide-react";

export default function GroupDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [menu, setMenu] = useState<any[]>([]);
  const [slots, setSlots] = useState<any[]>([]);
  const [slotId, setSlotId] = useState("");
  const [itemId, setItemId] = useState("");
  const [qty, setQty] = useState(1);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    try {
      const d = await apiFetch<any>(`/groups/${params.id}`);
      setData(d);
      if (d?.group?.pickup_slot_id) setSlotId((prev) => prev || d.group.pickup_slot_id);
      if (d?.group?.vendor_id) {
        apiFetch<any[]>(`/vendors/${d.group.vendor_id}/menu`).then(setMenu).catch(() => {});
        apiFetch<any[]>(`/pickup-slots?vendor_id=${d.group.vendor_id}`).then(setSlots).catch(() => {});
      }
    } catch (e: any) { setErr(e.message); }
  }, [params.id]);

  useEffect(() => { if (params.id) load(); }, [params.id, load]);

  const addItem = async () => {
    setErr(""); setMsg("");
    try {
      await apiFetch(`/groups/${params.id}/items`, { method: "POST", body: JSON.stringify({ menu_item_id: itemId, quantity: qty }) });
      setMsg("Item added."); setItemId(""); setQty(1); load();
    } catch (e: any) { setErr(e.message); }
  };

  const removeItem = async (id: string) => {
    try { await apiFetch(`/groups/${params.id}/items/${id}`, { method: "DELETE" }); load(); }
    catch (e: any) { setErr(e.message); }
  };

  const checkout = async () => {
    setErr(""); setMsg("");
    try {
      const q = slotId ? `?pickup_slot_id=${encodeURIComponent(slotId)}` : "";
      const r = await apiFetch<any>(`/groups/${params.id}/checkout${q}`, { method: "POST" });
      notifyOrdersChanged();
      setMsg(`Checked out! Order token ${r.pickup_token}`);
      load();
      setTimeout(() => router.push(`/orders/${r.order_id}`), 900);
    } catch (e: any) { setErr(e.message); }
  };

  const leaveGroup = async () => {
    if (!confirm("Leave this group and remove your items?")) return;
    try {
      await apiFetch(`/groups/${params.id}/leave`, { method: "POST" });
      router.push("/groups");
    } catch (e: any) { setErr(e.message); }
  };

  const copyCode = async () => {
    if (!data?.group?.invite_code) return;
    try {
      await navigator.clipboard.writeText(data.group.invite_code);
      setMsg(`Copied invite code ${data.group.invite_code}`);
    } catch {
      setMsg(`Invite code: ${data.group.invite_code}`);
    }
  };

  const isLeader = user && data?.group?.leader_id === user.id;

  return (
    <RequireAuth roles={["student"]}>
      <AppShell title={data?.group?.group_name || `Group ${data?.group?.invite_code || ""}`}>
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        {msg && <div className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">{msg}</div>}
        {data && (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-4">
              <div className="card p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-ink text-lg">{data.group.vendor_name}</div>
                  <div className="text-sm text-gray-500 flex flex-wrap items-center gap-2 mt-1">
                    <span>Code: <span className="font-mono font-semibold text-brand">{data.group.invite_code}</span></span>
                    <button type="button" onClick={copyCode} className="inline-flex items-center gap-1 rounded bg-brand-50 px-2 py-0.5 text-xs text-brand hover:bg-brand-100"><Copy size={11} /> Copy</button>
                    <span className={`badge ${statusColor(data.group.status)}`}>{data.group.status}</span>
                  </div>
                  {data.group.closes_at && (
                    <div className="text-xs text-gray-500 mt-1">Deadline: {new Date(data.group.closes_at).toLocaleString()}</div>
                  )}
                  {data.group.pickup_slot && (
                    <div className="text-xs text-gray-500 mt-0.5">Pickup slot: {data.group.pickup_slot.slot_date} · {data.group.pickup_slot.start_time}–{data.group.pickup_slot.end_time}</div>
                  )}
                </div>
                {!isLeader && data.group.status === "open" && (
                  <button type="button" onClick={leaveGroup} className="btn-ghost text-red-600 text-xs">
                    <LogOut size={14} /> Leave group
                  </button>
                )}
              </div>

              <div className="card p-5">
                <h2 className="font-semibold text-ink mb-3">Group items</h2>
                <div className="space-y-2">
                  {data.items.map((i: any) => (
                    <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-100 p-3 text-sm">
                      <div className="min-w-0 flex-1"><span className="font-medium">{i.item_name}</span> x{i.quantity} <span className="text-gray-500">• {i.user_name}</span></div>
                      <div className="flex items-center gap-3 shrink-0"><span>{formatPaise(i.line_total_paise)}</span>{data.group.status === "open" && (i.user_id === user?.id || isLeader) && <button className="text-red-600 text-xs hover:underline" onClick={() => removeItem(i.id)}>Remove</button>}</div>
                    </div>
                  ))}
                  {data.items.length === 0 && <div className="text-sm text-gray-500">No items yet.</div>}
                </div>
                <div className="mt-4 flex justify-between font-semibold border-t pt-3"><span>Group total</span><span className="text-brand">{formatPaise(data.total_paise)}</span></div>
              </div>
            </div>

            <div className="space-y-4">
              {data.group.status === "open" && (
                <div className="card p-5">
                  <h3 className="font-semibold text-ink mb-3">Add your item</h3>
                  <label className="label">Menu item</label>
                  <select className="input" value={itemId} onChange={(e) => setItemId(e.target.value)}>
                    <option value="">Select item</option>
                    {menu.filter((m: any) => m.is_available && m.stock_qty > 0).map((m: any) => (
                      <option key={m.id} value={m.id}>{m.name} - {formatPaise(m.price_paise)}</option>
                    ))}
                  </select>
                  <label className="label mt-3">Quantity</label>
                  <input className="input" type="number" min={1} max={20} value={qty} onChange={(e) => setQty(Number(e.target.value))} />
                  <button className="btn-primary w-full mt-4" onClick={addItem} disabled={!itemId}>Add to group</button>
                </div>
              )}

              <div className="card p-5 space-y-3">
                <h3 className="font-semibold text-ink">Individual contributions ({data.members.length})</h3>
                <div className="space-y-2 text-sm">
                  {data.members.map((m: any) => (
                    <div key={m.user_id} className="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2">
                      <div>
                        <span className="font-medium text-ink">{m.name}</span>
                        <span className="ml-1.5 text-xs text-gray-500">({m.role})</span>
                      </div>
                      <span className="font-semibold text-ink">{formatPaise(m.subtotal_paise || 0)}</span>
                    </div>
                  ))}
                </div>
                {isLeader && data.group.status === "open" && (
                  <div className="pt-2 border-t space-y-3">
                    <div>
                      <label className="label text-xs">Pickup slot for consolidated order</label>
                      <select className="input py-2 text-xs" value={slotId} onChange={(e) => setSlotId(e.target.value)}>
                        <option value="">ASAP / No slot</option>
                        {slots.map((s) => <option key={s.id} value={s.id}>{s.slot_date} · {String(s.start_time).slice(0, 5)}–{String(s.end_time).slice(0, 5)}</option>)}
                      </select>
                    </div>
                    <button className="btn-primary w-full" onClick={checkout} disabled={data.items.length === 0}>
                      Confirm &amp; checkout group order
                    </button>
                  </div>
                )}
                {data.group.status === "checked_out" && (
                  <div className="mt-2 text-sm text-green-700 bg-green-50 rounded p-3">This group has been checked out.</div>
                )}
              </div>
            </div>
          </div>
        )}
      </AppShell>
    </RequireAuth>
  );
}
