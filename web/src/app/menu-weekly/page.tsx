"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { apiFetch, formatPaise } from "@/lib/api";
import { Award, Repeat } from "lucide-react";

export default function MenuFlexPage() {
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState("");
  useEffect(() => { apiFetch<any>("/menus/weekly").then(setData).catch((e) => setErr(e.message)); }, []);

  return (
    <RequireAuth roles={["student"]}>
      <AppShell title="MenuFlex · Weekly Meal Calendar" subtitle="7-day campus meal planner with repetition tracking & MenuVote approved specials">
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}

        {data?.approved_specials?.length > 0 && (
          <div className="mb-5 card border-brand-200 bg-brand-50/40 p-4 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-ink text-sm">
              <Award size={16} className="text-brand" /> Approved MenuVote Specials
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {data.approved_specials.map((sp: any, idx: number) => (
                <div key={idx} className="rounded-lg bg-white border border-brand-100 p-3 text-xs">
                  <div className="font-semibold text-brand-700">{sp.approved_dishes.join(", ")}</div>
                  <div className="text-gray-600 mt-0.5">From poll: {sp.poll_title}</div>
                  {sp.note && <div className="text-gray-500 mt-0.5">{sp.note}</div>}
                </div>
              ))}
            </div>
          </div>
        )}

        {data?.repetitions?.length > 0 && (
          <div className="mb-5 card p-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 font-semibold text-ink"><Repeat size={13} className="text-brand" /> Repetition indicators:</span>
            {data.repetitions.map((r: any) => (
              <span key={r.name} className="rounded-full bg-gray-100 px-2.5 py-1 text-gray-700">
                {r.name} ({r.count}× this week)
              </span>
            ))}
          </div>
        )}

        <div className="space-y-4">
          {(data?.days || []).map((d: any) => (
            <div key={d.day} className="card p-4">
              <div className="font-semibold text-ink mb-3">{d.day}</div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {(["breakfast", "lunch", "snacks", "dinner"] as const).map((meal) => (
                  <div key={meal} className="rounded-lg bg-gray-50 p-3">
                    <div className="text-xs font-medium uppercase tracking-wide text-gray-500 mb-2">{meal}</div>
                    <div className="space-y-2.5">
                      {(d[meal] || []).length === 0 && <div className="text-xs text-gray-400">No items listed</div>}
                      {(d[meal] || []).map((it: any) => (
                        <Link key={it.id} href={`/vendors/${it.vendor_id}`} className="block rounded-lg bg-white p-2 border border-gray-100 hover:border-brand-200 text-sm">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-gray-900 font-medium truncate">{it.name}</span>
                            <span className={`text-[10px] shrink-0 ${it.is_veg ? "text-green-600" : "text-red-600"}`}>{it.is_veg ? "● Veg" : "● Non-veg"}</span>
                          </div>
                          <div className="text-xs text-gray-500">{it.vendor_name} • {formatPaise(it.price_paise)}</div>
                          {it.allergens && <div className="text-[10px] text-amber-700 mt-0.5">Allergens: {it.allergens}</div>}
                        </Link>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {!data && !err && <div className="text-sm text-gray-500">Loading weekly menu...</div>}
        </div>
      </AppShell>
    </RequireAuth>
  );
}
