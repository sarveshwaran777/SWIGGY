"use client";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { apiFetch, statusColor } from "@/lib/api";
import { CheckCircle2, Lightbulb } from "lucide-react";

export default function PollsPage() {
  const [polls, setPolls] = useState<any[]>([]);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [dishName, setDishName] = useState("");
  const [mealCat, setMealCat] = useState("lunch");
  const [isVeg, setIsVeg] = useState(true);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(() => {
    apiFetch<any[]>("/polls/active").then(setPolls).catch((e) => setErr(e.message));
    apiFetch<any[]>("/polls/suggestions").then(setSuggestions).catch(() => {});
  }, []);

  useEffect(() => { load(); }, [load]);

  const vote = async (pollId: string, optionId: string) => {
    setErr(""); setMsg("");
    try {
      await apiFetch(`/polls/${pollId}/vote`, { method: "POST", body: JSON.stringify({ option_ids: [optionId] }) });
      setMsg("Vote recorded.");
      load();
    } catch (e: any) { setErr(e.message); }
  };

  const suggest = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setMsg("");
    try {
      await apiFetch("/polls/suggestions", {
        method: "POST",
        body: JSON.stringify({ dish_name: dishName, meal_category: mealCat, is_veg: isVeg, reason: reason || null }),
      });
      setDishName(""); setReason("");
      setMsg("Dish suggestion submitted for admin review.");
      load();
    } catch (e: any) { setErr(e.message); }
  };

  return (
    <RequireAuth roles={["student"]}>
      <AppShell title="MenuVote" subtitle="Democratic campus menu voting & dish suggestions">
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        {msg && <div className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">{msg}</div>}

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-4">
            {polls.map((p) => {
              const total = p.options.reduce((s: number, o: any) => s + o.vote_count, 0);
              const approvedSet = new Set<string>(p.approved_option_ids || []);
              return (
                <div key={p.id} className="card p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-semibold text-ink">{p.title}</h2>
                      {p.description && <p className="text-sm text-gray-600 mt-1">{p.description}</p>}
                    </div>
                    <span className={`badge ${statusColor(p.status)}`}>{p.status}</span>
                  </div>

                  <div className="space-y-3">
                    {p.options.map((o: any) => {
                      const pct = total ? Math.round((o.vote_count / total) * 100) : 0;
                      const mine = p.my_votes?.includes(o.id);
                      return (
                        <div key={o.id} className="rounded-lg border border-gray-100 p-3">
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                            <div className="min-w-0">
                              <div className="font-medium text-gray-900">{o.label} {mine && <span className="text-xs text-brand font-semibold">(your vote)</span>}</div>
                              {o.description && <div className="text-xs text-gray-500">{o.description}</div>}
                            </div>
                            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                              <span className="text-xs sm:text-sm text-gray-500">{o.vote_count} votes ({pct}%)</span>
                              {p.status === "open" && <button className="btn-secondary px-3 py-1.5" onClick={() => vote(p.id, o.id)}>{mine ? "Voted" : "Vote"}</button>}
                            </div>
                          </div>
                          <div className="mt-2 h-2 rounded-full bg-gray-100"><div className="h-2 rounded-full bg-brand" style={{ width: `${pct}%` }} /></div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Separate Final Approved Menu table */}
                  {p.status === "approved" && (
                    <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-4 space-y-2">
                      <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                        <CheckCircle2 size={16} className="text-brand" /> Final Approved Menu Decision
                      </div>
                      {p.approved_menu_note && <p className="text-xs text-gray-600">{p.approved_menu_note}</p>}
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-gray-500 border-b border-brand-100">
                            <th className="py-1.5">Dish</th>
                            <th className="py-1.5">Votes</th>
                            <th className="py-1.5 text-right">Final Decision</th>
                          </tr>
                        </thead>
                        <tbody>
                          {p.options.map((o: any) => {
                            const isApproved = approvedSet.size > 0 ? approvedSet.has(o.id) : o.vote_count === Math.max(...p.options.map((x: any) => x.vote_count));
                            return (
                              <tr key={o.id} className="border-b border-brand-100/50 last:border-0">
                                <td className="py-1.5 font-medium text-ink">{o.label}</td>
                                <td className="py-1.5 text-gray-600">{o.vote_count}</td>
                                <td className="py-1.5 text-right">
                                  <span className={`badge ${isApproved ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-500"}`}>
                                    {isApproved ? "Approved" : "Not selected"}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="text-xs text-gray-500">
                    Total votes: {total} {p.closes_at ? `• Closes: ${new Date(p.closes_at).toLocaleString()}` : ""}
                  </div>
                </div>
              );
            })}
            {polls.length === 0 && <div className="card p-6 text-sm text-gray-500">No active polls right now.</div>}
          </div>

          <div className="space-y-4">
            <div className="card p-5">
              <h2 className="font-semibold text-ink flex items-center gap-2 mb-1"><Lightbulb size={17} className="text-brand" /> Suggest a dish</h2>
              <p className="text-xs text-gray-500 mb-4">Propose a new dish for upcoming campus polls and menus.</p>
              <form onSubmit={suggest} className="space-y-3">
                <div>
                  <label className="label">Dish name</label>
                  <input className="input" value={dishName} onChange={(e) => setDishName(e.target.value)} required placeholder="e.g. Chicken Shawarma, Veg Noodles" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="label">Meal</label>
                    <select className="input" value={mealCat} onChange={(e) => setMealCat(e.target.value)}>
                      {["breakfast", "lunch", "snacks", "dinner"].map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  <div className="flex items-end pb-2">
                    <label className="flex items-center gap-2 text-sm text-gray-700">
                      <input type="checkbox" checked={isVeg} onChange={(e) => setIsVeg(e.target.checked)} className="accent-[#FC8019]" /> Veg
                    </label>
                  </div>
                </div>
                <div>
                  <label className="label">Why add it? (optional)</label>
                  <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Popular after afternoon labs" />
                </div>
                <button className="btn-primary w-full" type="submit">Send suggestion</button>
              </form>
            </div>

            <div className="card p-5">
              <h3 className="font-semibold text-ink mb-3 text-sm">Campus dish suggestions ({suggestions.length})</h3>
              <div className="space-y-2">
                {suggestions.slice(0, 8).map((s) => (
                  <div key={s.id} className="rounded-lg border border-gray-100 p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ink">{s.dish_name}</span>
                      <span className={`badge ${statusColor(s.status)}`}>{s.status}</span>
                    </div>
                    <div className="text-gray-500 mt-0.5 capitalize">{s.meal_category} · {s.is_veg ? "Veg" : "Non-veg"} {s.student_name ? `· by ${s.student_name}` : ""}</div>
                    {s.admin_note && <div className="text-brand mt-1">Admin: {s.admin_note}</div>}
                  </div>
                ))}
                {suggestions.length === 0 && <div className="text-xs text-gray-500">No dish suggestions yet.</div>}
              </div>
            </div>
          </div>
        </div>
      </AppShell>
    </RequireAuth>
  );
}
