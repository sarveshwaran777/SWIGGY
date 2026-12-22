"use client";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { apiFetch } from "@/lib/api";
import { Plus, Trash2, X } from "lucide-react";

const emptyForm = {
  name: "",
  cuisine_type: "",
  description: "",
  opening_time: "08:00",
  closing_time: "20:00",
  is_approved: true,
  owner_name: "",
  owner_email: "",
  owner_phone: "",
  owner_password: "",
};

export default function AdminVendorsPage() {
  const [vendors, setVendors] = useState<any[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [includeRemoved, setIncludeRemoved] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    try {
      const rows = await apiFetch<any[]>(`/admin/vendors${includeRemoved ? "?include_removed=true" : ""}`);
      setVendors(rows);
    } catch (e: any) {
      setErr(e.message);
    }
  }, [includeRemoved]);

  useEffect(() => { load(); }, [load]);

  const addVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setMsg(""); setSaving(true);
    try {
      const created = await apiFetch<any>("/admin/vendors", {
        method: "POST",
        body: JSON.stringify(form),
      });
      setMsg(`Vendor "${created.name}" added! Login: ${created.owner_email}`);
      setForm(emptyForm);
      setShowAdd(false);
      await load();
    } catch (e: any) {
      setErr(e.message || "Could not add vendor");
    } finally {
      setSaving(false);
    }
  };

  const approve = async (id: string, approveVal: boolean) => {
    setErr(""); setMsg("");
    try {
      await apiFetch(`/admin/vendors/${id}/approve?approve=${approveVal}`, { method: "POST" });
      setMsg(approveVal ? "Vendor approved." : "Vendor set to pending.");
      load();
    } catch (e: any) { setErr(e.message); }
  };

  const toggleActive = async (id: string, active: boolean) => {
    setErr(""); setMsg("");
    try {
      await apiFetch(`/admin/vendors/${id}/active?active=${active}`, { method: "PATCH" });
      setMsg(active ? "Vendor activated." : "Vendor paused.");
      load();
    } catch (e: any) { setErr(e.message); }
  };

  const removeVendor = async (v: any) => {
    const note = v.orders > 0
      ? `"${v.name}" has ${v.orders} historical order(s), so removing it will deactivate the outlet, hide its menu, and disable its vendor login while preserving past student receipts.`
      : `Permanently remove "${v.name}" and its vendor login (${v.owner_email || "owner"})?`;
    if (!confirm(note)) return;
    setErr(""); setMsg("");
    try {
      const res = await apiFetch<any>(`/admin/vendors/${v.id}`, { method: "DELETE" });
      setMsg(res.message || "Vendor removed.");
      load();
    } catch (e: any) { setErr(e.message); }
  };

  return (
    <RequireAuth roles={["admin"]}>
      <AppShell
        title="Vendor Management"
        subtitle="Add campus canteens, approve registrations, or remove outlets"
        action={
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer">
              <input
                type="checkbox"
                checked={includeRemoved}
                onChange={(e) => setIncludeRemoved(e.target.checked)}
                className="accent-[#FC8019]"
              />
              Show removed
            </label>
            <button onClick={() => setShowAdd(!showAdd)} className="btn-primary">
              {showAdd ? <><X size={15} /> Close form</> : <><Plus size={15} /> Add vendor</>}
            </button>
          </div>
        }
      >
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        {msg && <div className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">{msg}</div>}

        {showAdd && (
          <form onSubmit={addVendor} className="mb-6 card p-5 space-y-4 border-brand-200">
            <h2 className="font-semibold text-ink">Add new campus vendor</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="label">Outlet / canteen name *</label>
                <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required placeholder="e.g. South Block Cafe" />
              </div>
              <div>
                <label className="label">Cuisine types</label>
                <input className="input" value={form.cuisine_type} onChange={(e) => setForm({ ...form, cuisine_type: e.target.value })} placeholder="e.g. South Indian, Snacks, Beverages" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="label">Opens</label><input className="input" type="time" value={form.opening_time} onChange={(e) => setForm({ ...form, opening_time: e.target.value })} /></div>
                <div><label className="label">Closes</label><input className="input" type="time" value={form.closing_time} onChange={(e) => setForm({ ...form, closing_time: e.target.value })} /></div>
              </div>
            </div>
            <div>
              <label className="label">Description (optional)</label>
              <input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Short description for students" />
            </div>

            <div className="border-t border-gray-100 pt-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">Vendor login account</div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="label">Manager name *</label>
                  <input className="input" value={form.owner_name} onChange={(e) => setForm({ ...form, owner_name: e.target.value })} required placeholder="e.g. Ramesh Kumar" />
                </div>
                <div>
                  <label className="label">Manager email *</label>
                  <input className="input" type="email" value={form.owner_email} onChange={(e) => setForm({ ...form, owner_email: e.target.value })} required placeholder="cafe@college.edu" />
                </div>
                <div>
                  <label className="label">Phone</label>
                  <input className="input" value={form.owner_phone} onChange={(e) => setForm({ ...form, owner_phone: e.target.value })} placeholder="9876543210" />
                </div>
                <div>
                  <label className="label">Password *</label>
                  <input className="input" type="password" minLength={6} value={form.owner_password} onChange={(e) => setForm({ ...form, owner_password: e.target.value })} required placeholder="Min 6 chars" />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                <input type="checkbox" checked={form.is_approved} onChange={(e) => setForm({ ...form, is_approved: e.target.checked })} className="accent-[#FC8019]" />
                Approve immediately (visible to students right away)
              </label>
              <div className="flex gap-2">
                <button type="button" onClick={() => setShowAdd(false)} className="btn-ghost">Cancel</button>
                <button type="submit" disabled={saving} className="btn-primary">{saving ? "Adding..." : "Create vendor"}</button>
              </div>
            </div>
          </form>
        )}

        <div className="card overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-600">
              <tr>
                <th className="p-3">Vendor</th>
                <th className="p-3">Manager &amp; Login</th>
                <th className="p-3">Cuisine</th>
                <th className="p-3">Orders</th>
                <th className="p-3">Avg rating</th>
                <th className="p-3">Status</th>
                <th className="p-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {vendors.map((v) => {
                const isRemoved = !v.is_active && !v.is_approved;
                return (
                  <tr key={v.id} className={`border-t border-gray-100 ${isRemoved ? "opacity-60 bg-gray-50" : ""}`}>
                    <td className="p-3">
                      <div className="font-medium text-gray-900">{v.name}</div>
                      {v.opening_time && <div className="text-xs text-gray-400">{v.opening_time}–{v.closing_time}</div>}
                    </td>
                    <td className="p-3 text-xs">
                      <div className="font-medium text-gray-800">{v.owner_name || "-"}</div>
                      <div className="text-gray-500">{v.owner_email || "-"}</div>
                    </td>
                    <td className="p-3 text-gray-600">{v.cuisine_type || "-"}</td>
                    <td className="p-3">{v.orders}</td>
                    <td className="p-3">{v.avg_rating ?? "-"}</td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1">
                        <span className={`badge ${v.is_approved ? "bg-green-50 text-green-700" : isRemoved ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>
                          {v.is_approved ? "Approved" : isRemoved ? "Removed" : "Pending"}
                        </span>
                        {!isRemoved && !v.is_active && <span className="badge bg-gray-100 text-gray-600">Paused</span>}
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {v.is_approved ? (
                          <button className="btn-ghost px-2.5 py-1 text-xs text-amber-700" onClick={() => approve(v.id, false)}>Unapprove</button>
                        ) : (
                          <button className="btn-secondary px-2.5 py-1 text-xs" onClick={() => approve(v.id, true)}>Approve</button>
                        )}
                        {!isRemoved && (
                          <button className="btn-ghost px-2.5 py-1 text-xs" onClick={() => toggleActive(v.id, !v.is_active)}>
                            {v.is_active ? "Pause" : "Activate"}
                          </button>
                        )}
                        {!isRemoved && (
                          <button className="btn-ghost px-2.5 py-1 text-xs text-red-600" onClick={() => removeVendor(v)} title="Remove vendor">
                            <Trash2 size={13} /> Remove
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {vendors.length === 0 && <div className="p-6 text-sm text-gray-500">No vendors found.</div>}
        </div>
      </AppShell>
    </RequireAuth>
  );
}
