"use client";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { apiFetch, assetUrl, formatPaise } from "@/lib/api";
import Link from "next/link";
import { Sparkles } from "lucide-react";

const PRESETS = [30, 50, 75, 100, 150];
const CATEGORIES = ["all", "breakfast", "lunch", "snacks", "dinner", "beverage"];

export default function BudgetPage() {
  const [max, setMax] = useState(100);
  const [vegOnly, setVegOnly] = useState(false);
  const [category, setCategory] = useState("all");
  const [items, setItems] = useState<any[]>([]);
  const [combos, setCombos] = useState<any[]>([]);
  const [tip, setTip] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [err, setErr] = useState("");

  const search = useCallback(async (budgetOverride?: number) => {
    setErr("");
    const limit = budgetOverride ?? max;
    try {
      const data = await apiFetch<any>(
        `/budget/recommendations?max_price_paise=${Math.round(limit * 100)}&veg_only=${vegOnly}&category=${category}`
      );
      setItems(data.items || []);
      setCombos(data.combos || []);
      setTip(data.tip || "");
      setLoaded(true);
    } catch (e: any) { setErr(e.message); }
  }, [max, vegOnly, category]);

  useEffect(() => { search(); }, [search]);

  return (
    <RequireAuth roles={["student"]}>
      <AppShell title="BudgetBite" subtitle="Smart campus meals & combinations matched to your daily budget">
        <div className="card p-5 mb-6 space-y-4">
          {err && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-gray-500">Quick budgets:</span>
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => { setMax(p); search(p); }}
                className={`rounded-full px-3 py-1 text-xs font-medium ${max === p ? "bg-brand text-white" : "bg-brand-50 text-brand-700 hover:bg-brand-100"}`}
              >
                ₹{p}
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label className="label">Custom max budget (₹)</label>
              <input className="input" type="number" min={10} value={max} onChange={(e) => setMax(Number(e.target.value))} />
            </div>
            <div>
              <label className="label">Meal category</label>
              <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c === "all" ? "All categories" : c}</option>)}
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm text-gray-700 pb-2 cursor-pointer">
              <input type="checkbox" checked={vegOnly} onChange={(e) => setVegOnly(e.target.checked)} className="accent-[#FC8019]" /> Veg only
            </label>
            <button className="btn-primary" onClick={() => search()}>Find meals</button>
          </div>
          {tip && <div className="text-xs text-gray-500">{tip}</div>}
        </div>

        {combos.length > 0 && (
          <div className="mb-6">
            <h2 className="font-semibold text-ink mb-3 flex items-center gap-2">
              <Sparkles size={16} className="text-brand" /> Smart budget meal combinations (under ₹{max})
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {combos.map((c, idx) => (
                <Link key={idx} href={`/vendors/${c.vendor_id}`} className="card p-4 hover:border-brand-200 transition-colors space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-brand">{c.vendor_name}</span>
                    <span className="font-semibold text-ink">{formatPaise(c.total_paise)}</span>
                  </div>
                  <div className="text-sm font-medium text-ink">
                    {c.items.map((x: any) => `${x.name} (${formatPaise(x.price_paise)})`).join(" + ")}
                  </div>
                  <div className="text-[11px] text-gray-500">{c.savings_note}</div>
                </Link>
              ))}
            </div>
          </div>
        )}

        <h2 className="font-semibold text-ink mb-3">Individual items ({items.length})</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((i) => (
            <Link key={i.id} href={`/vendors/${i.vendor_id}`} className="card p-4 flex items-center gap-3 hover:border-brand-200">
              <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-gray-100">
                {i.image_url ? <img src={assetUrl(i.image_url)} alt={i.name} className="h-full w-full object-cover" /> : null}
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-medium text-gray-900 truncate">{i.name}</div>
                <div className="text-xs text-gray-500">{i.vendor_name} • {i.category}</div>
                <div className="mt-1 flex items-center justify-between">
                  <span className="font-semibold text-brand">{formatPaise(i.price_paise)}</span>
                  <span className={`text-xs ${i.is_veg ? "text-green-600" : "text-red-600"}`}>{i.is_veg ? "Veg" : "Non-veg"}</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
        {loaded && items.length === 0 && <div className="text-sm text-gray-500">No items found under this budget. Try increasing it.</div>}
      </AppShell>
    </RequireAuth>
  );
}
