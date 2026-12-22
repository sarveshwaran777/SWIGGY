"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { apiFetch, statusColor } from "@/lib/api";

export default function GroupsPage() {
  const router = useRouter();
  const [vendors, setVendors] = useState<any[]>([]);
  const [slots, setSlots] = useState<any[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [vendorId, setVendorId] = useState("");
  const [groupName, setGroupName] = useState("");
  const [slotId, setSlotId] = useState("");
  const [closesAt, setClosesAt] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  const load = () => {
    apiFetch<any[]>("/vendors").then(setVendors).catch(() => {});
    apiFetch<any[]>("/groups/mine").then(setGroups).catch(() => {});
  };
  useEffect(() => { load(); }, []);

  useEffect(() => {
    setSlotId("");
    if (!vendorId) { setSlots([]); return; }
    apiFetch<any[]>(`/pickup-slots?vendor_id=${vendorId}`).then(setSlots).catch(() => setSlots([]));
  }, [vendorId]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setMsg("");
    try {
      const g = await apiFetch<any>("/groups", {
        method: "POST",
        body: JSON.stringify({
          vendor_id: vendorId,
          group_name: groupName.trim() || null,
          pickup_slot_id: slotId || null,
          closes_at: closesAt ? new Date(closesAt).toISOString() : null,
        }),
      });
      setMsg(`Group created! Share invite code: ${g.invite_code}`);
      setGroupName("");
      load();
      router.push(`/groups/${g.id}`);
    } catch (e: any) { setErr(e.message); }
  };

  const join = async () => {
    setErr(""); setMsg("");
    try {
      const g = await apiFetch<any>(`/groups/${joinCode.trim().toUpperCase()}/join`, { method: "POST" });
      setMsg(`Joined group ${g.invite_code}`);
      setJoinCode("");
      load();
      router.push(`/groups/${g.id}`);
    } catch (e: any) { setErr(e.message); }
  };

  return (
    <RequireAuth roles={["student"]}>
      <AppShell title="GroupBite" subtitle="Order together with friends — separate member items, one consolidated campus order">
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        {msg && <div className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">{msg}</div>}
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card p-5 space-y-5">
            <form onSubmit={create} className="space-y-3">
              <h2 className="font-semibold text-ink">Create a group order</h2>
              <div>
                <label className="label">Group name</label>
                <input className="input" value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="e.g. Friday Lunch, CSE Lab Crew" />
              </div>
              <div>
                <label className="label">Vendor *</label>
                <select className="input" value={vendorId} onChange={(e) => setVendorId(e.target.value)} required>
                  <option value="">Select vendor</option>
                  {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label">Pickup slot (optional)</label>
                  <select className="input" value={slotId} onChange={(e) => setSlotId(e.target.value)} disabled={!vendorId}>
                    <option value="">Select a slot</option>
                    {slots.map((s) => <option key={s.id} value={s.id}>{s.slot_date} · {String(s.start_time).slice(0, 5)}–{String(s.end_time).slice(0, 5)}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Order deadline (optional)</label>
                  <input className="input" type="datetime-local" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} />
                </div>
              </div>
              <button className="btn-primary" type="submit" disabled={!vendorId}>Create group</button>
            </form>

            <div className="border-t pt-4">
              <h3 className="font-medium text-ink mb-2">Join with invite code</h3>
              <div className="flex gap-2">
                <input className="input font-mono" value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} placeholder="INVITE CODE" />
                <button className="btn-secondary" type="button" onClick={join} disabled={!joinCode.trim()}>Join</button>
              </div>
            </div>
          </div>

          <div className="card p-5">
            <h2 className="font-semibold text-ink mb-4">My groups ({groups.length})</h2>
            <div className="space-y-3">
              {groups.map((g) => (
                <Link key={g.id} href={`/groups/${g.id}`} className="block rounded-xl border border-gray-100 p-3.5 hover:border-brand-200">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-gray-900">
                      {g.group_name || `Group ${g.invite_code}`}
                    </div>
                    <span className={`badge ${statusColor(g.status)}`}>{g.status}</span>
                  </div>
                  <div className="text-xs text-gray-500 mt-1 flex flex-wrap gap-x-3 gap-y-1">
                    <span>{g.vendor_name || "Vendor"}</span>
                    <span className="font-mono text-brand">Code: {g.invite_code}</span>
                    <span>{g.member_count || 1} member{(g.member_count || 1) > 1 ? "s" : ""}</span>
                  </div>
                </Link>
              ))}
              {groups.length === 0 && <div className="text-sm text-gray-500">No groups yet.</div>}
            </div>
          </div>
        </div>
      </AppShell>
    </RequireAuth>
  );
}
