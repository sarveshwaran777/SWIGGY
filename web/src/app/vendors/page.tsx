"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { apiFetch, assetUrl, formatPaise } from "@/lib/api";
import { Search, Star, Timer } from "lucide-react";

const CUISINES = ["All", "South Indian", "North Indian", "Biryani", "Chinese", "Fast Food", "Snacks", "Healthy", "Desserts", "Beverages"];
const PRICE_FILTERS = [
  { key: "", label: "Any price" },
  { key: "under_30", label: "Under ₹30" },
  { key: "30_50", label: "₹30–₹50" },
  { key: "50_100", label: "₹50–₹100" },
  { key: "above_100", label: "Above ₹100" },
];

export default function VendorsPage() {
  const [vendors, setVendors] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [cuisine, setCuisine] = useState("All");
  const [priceBucket, setPriceBucket] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("search", q.trim());
      if (cuisine && cuisine !== "All") params.set("cuisine", cuisine);
      if (priceBucket) params.set("price_bucket", priceBucket);
      if (vegOnly) params.set("veg_only", "true");
      const qs = params.toString();
      setVendors(await apiFetch<any[]>(`/vendors${qs ? `?${qs}` : ""}`));
    } finally {
      setLoading(false);
    }
  }, [q, cuisine, priceBucket, vegOnly]);

  useEffect(() => { load(); }, [load]);

  return (
    <RequireAuth roles={["student"]}>
      <AppShell
        title="FoodDiscovery"
        subtitle="Campus-approved canteens for fast pickup"
        action={<div className="flex gap-2"><Link href="/budget" className="btn-secondary">BudgetBite</Link><Link href="/menu-weekly" className="btn-secondary">MenuFlex</Link></div>}
      >
        <div className="card p-4 mb-5 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-3 text-gray-400" />
              <input className="input pl-9" placeholder="Search vendors or cuisines..." value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && load()} />
            </div>
            <label className="flex items-center gap-2 text-sm text-gray-700 px-2">
              <input type="checkbox" checked={vegOnly} onChange={(e) => setVegOnly(e.target.checked)} className="accent-[#FC8019]" /> Veg options
            </label>
            <button className="btn-primary" onClick={load}>Search</button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {CUISINES.map((c) => (
              <button key={c} onClick={() => setCuisine(c)} className={`rounded-full px-3 py-1 text-xs font-medium ${cuisine === c ? "bg-brand text-white" : "bg-gray-100 text-gray-700 hover:bg-brand-50"}`}>{c}</button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-2.5">
            <span className="text-xs text-gray-500">Price range:</span>
            {PRICE_FILTERS.map((pf) => (
              <button key={pf.key} onClick={() => setPriceBucket(pf.key)} className={`rounded-full px-3 py-1 text-xs ${priceBucket === pf.key ? "bg-ink text-white" : "bg-white border border-gray-200 text-gray-700 hover:bg-gray-50"}`}>{pf.label}</button>
            ))}
          </div>
        </div>

        {loading ? <div className="text-sm text-gray-500">Loading vendors...</div> : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {vendors.map((v) => (
              <Link key={v.id} href={`/vendors/${v.id}`} className="card overflow-hidden hover:border-brand-200 transition-colors">
                <div className="relative h-36 w-full bg-gray-100">
                  {v.image_url ? (
                    <img src={assetUrl(v.image_url)} alt={v.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-brand-50 text-2xl font-bold text-brand">{v.name?.slice(0, 1)}</div>
                  )}
                  <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-medium text-ink shadow-sm">
                    Campus Pickup
                  </span>
                </div>
                <div className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-semibold text-ink">{v.name}</div>
                      <div className="text-sm text-gray-500">{v.cuisine_type || "Campus vendor"}</div>
                    </div>
                    {v.avg_rating ? (
                      <span className="badge bg-amber-50 text-amber-800 gap-1">
                        <Star size={11} className="fill-amber-400 text-amber-400" /> {v.avg_rating} ({v.review_count})
                      </span>
                    ) : (
                      <span className="badge bg-green-50 text-green-700">Open</span>
                    )}
                  </div>
                  <p className="mt-2.5 text-sm text-gray-600 line-clamp-2">{v.description || "Campus-approved vendor."}</p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
                    <span className="inline-flex items-center gap-1"><Timer size={12} className="text-brand" /> ~{v.est_wait_mins ?? 5} mins ({v.queue_status || "Fast"})</span>
                    <span>{v.min_price_paise != null ? `${formatPaise(v.min_price_paise)}+` : ""}</span>
                  </div>
                  <div className="mt-3 pt-3 border-t border-gray-50 flex items-center justify-between text-sm">
                    <span className="text-gray-500">{v.opening_time ? `${v.opening_time} - ${v.closing_time}` : "Hours not set"}</span>
                    <span className="text-brand font-medium">View menu →</span>
                  </div>
                </div>
              </Link>
            ))}
            {vendors.length === 0 && <div className="text-sm text-gray-500">No vendors match these filters.</div>}
          </div>
        )}
      </AppShell>
    </RequireAuth>
  );
}
