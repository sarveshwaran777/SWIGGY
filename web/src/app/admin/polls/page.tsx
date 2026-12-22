"use client";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { apiFetch, statusColor } from "@/lib/api";

export default function AdminPollsPage() {
  const [polls, setPolls] = useState<any[]>([]);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [selectedOpts, setSelectedOpts] = useState<Record<string, string[]>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState({ title: "", description: "", options: "Paneer Fried Rice\nChicken Biryani\nMasala Dosa\nVeg Noodles" });

  const load = useCallback(() => {
    apiFetch<any[]>("/polls/active").then(setPolls).catch((e) => setErr(e.message));
    apiFetch<any[]>("/polls/suggestions").then(setSuggestions).catch(() => {});
  }, []);

  useEffect(() => { load(); }, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setMsg("");
    try {
      const options = form.options.split("\n").map((s) => s.trim()).filter(Boolean).map((label) => ({ label }));
      await apiFetch("/admin/polls", { method: "POST", body: JSON.stringify({ title: form.title, description: form.description, is_multiple_choice: false, max_choices: 1, options }) });
      setMsg("Poll created and opened.");
      setForm({ title: "", description: "", options: "" });
      load();
    } catch (e: any) { setErr(e.message); }
  };

  const setStatus = async (id: string, status: string) => {
    await apiFetch(`/admin/polls/${id}/status?status_value=${status}`, { method: "PATCH" });
    load();
  };

  const toggleOpt = (pollId: string, optId: string) => {
    setSelectedOpts((prev) => {
      const cur = prev[pollId] || [];
      return { ...prev, [pollId]: cur.includes(optId) ? cur.filter((x) => x !== optId) : [...cur, optId] };
    });
  };

  const approve = async (id: string) => {
    setErr(""); setMsg("");
    const note = notes[id] || "Approved based on votes, vendor capacity, and feasibility.";
    const optIds = (selectedOpts[id] || []).join(",");
    await apiFetch(`/admin/polls/${id}/approve-menu?note=${encodeURIComponent(note)}&option_ids=${encodeURIComponent(optIds)}`, { method: "POST" });
    setMsg("Final menu approved and published to MenuFlex.");
    load();
  };

  const reviewSuggestion = async (id: string, statusValue: string) => {
    await apiFetch(`/admin/suggestions/${id}?status_value=${statusValue}`, { method: "PATCH" });
    load();
  };

  return (
    <RequireAuth roles={["admin"]}>
      <AppShell title="MenuVote Management" subtitle="Create polls, approve final menus, and review student dish suggestions">
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        {msg && <div className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">{msg}</div>}
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-4">
            <div className="card p-5">
              <h2 className="font-semibold mb-4">Create poll</h2>
              <form onSubmit={create} className="space-y-3">
                <div><label className="label">Title</label><input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></div>
                <div><label className="label">Description</label><input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
                <div><label className="label">Options (one per line)</label><textarea className="input min-h-[120px]" value={form.options} onChange={(e) => setForm({ ...form, options: e.target.value })} required /></div>
                <button className="btn-primary w-full" type="submit">Create &amp; open poll</button>
              </form>
            </div>

            <div className="card p-5">
              <h2 className="font-semibold mb-3">Student dish suggestions ({suggestions.length})</h2>
              <div className="space-y-2.5">
                {suggestions.map((s) => (
                  <div key={s.id} className="rounded-lg border border-gray-100 p-3 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{s.dish_name}</span>
                      <span className={`badge ${statusColor(s.status)}`}>{s.status}</span>
                    </div>
                    <div className="text-gray-500 capitalize">{s.meal_category} · {s.is_veg ? "Veg" : "Non-veg"} · {s.student_name}</div>
                    {s.reason && <div className="text-gray-600">{s.reason}</div>}
                    <div className="flex gap-2">
                      <button onClick={() => reviewSuggestion(s.id, "approved")} className="btn-secondary px-2.5 py-1 text-xs">Approve</button>
                      <button onClick={() => reviewSuggestion(s.id, "rejected")} className="btn-ghost px-2.5 py-1 text-xs text-red-600">Reject</button>
                    </div>
                  </div>
                ))}
                {suggestions.length === 0 && <div className="text-xs text-gray-500">No suggestions yet.</div>}
              </div>
            </div>
          </div>

          <div className="lg:col-span-2 space-y-3">
            {polls.map((p) => (
              <div key={p.id} className="card p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-medium text-gray-900">{p.title}</div>
                    <div className="text-sm text-gray-500">{p.description}</div>
                  </div>
                  <span className={`badge ${statusColor(p.status)}`}>{p.status}</span>
                </div>
                <div className="space-y-1.5">
                  <div className="text-xs text-gray-500">Select winning dish(es) to approve:</div>
                  <div className="flex flex-wrap gap-2">
                    {p.options.map((o: any) => {
                      const picked = (selectedOpts[p.id] || p.approved_option_ids || []).includes(o.id);
                      return (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => toggleOpt(p.id, o.id)}
                          className={`rounded-lg border px-3 py-1.5 text-xs ${picked ? "border-brand bg-brand-50 text-brand-700 font-semibold" : "border-gray-200 text-gray-700"}`}
                        >
                          {o.label} ({o.vote_count} votes)
                        </button>
                      );
                    })}
                  </div>
                </div>
                <input
                  className="input py-2 text-xs"
                  placeholder="Approval note (optional)..."
                  value={notes[p.id] ?? p.approved_menu_note ?? ""}
                  onChange={(e) => setNotes((n) => ({ ...n, [p.id]: e.target.value }))}
                />
                <div className="flex flex-wrap gap-2">
                  {p.status !== "closed" && <button className="btn-secondary" onClick={() => setStatus(p.id, "closed")}>Close</button>}
                  {p.status !== "open" && <button className="btn-secondary" onClick={() => setStatus(p.id, "open")}>Open</button>}
                  <button className="btn-primary" onClick={() => approve(p.id)}>Approve final menu</button>
                </div>
              </div>
            ))}
            {polls.length === 0 && <div className="card p-6 text-sm text-gray-500">No polls yet.</div>}
          </div>
        </div>
      </AppShell>
    </RequireAuth>
  );
}
