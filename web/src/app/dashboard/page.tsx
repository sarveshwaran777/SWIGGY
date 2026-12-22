"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { apiFetch, assetUrl, formatPaise, statusColor } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { UtensilsCrossed, Vote, MessageSquare, Clock3, Users, Wallet, Star, Timer } from "lucide-react";

const MEALS = [
  { key: "breakfast", label: "Breakfast" },
  { key: "lunch", label: "Lunch" },
  { key: "snacks", label: "Evening snacks" },
  { key: "dinner", label: "Dinner" },
  { key: "beverage", label: "Beverages" },
] as const;

export default function DashboardPage() {
  const { user } = useAuth();
  const [home, setHome] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [pendingReviews, setPendingReviews] = useState<any[]>([]);
  const [mealTab, setMealTab] = useState<string>("lunch");
  const [joinCode, setJoinCode] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(() => {
    apiFetch<any>("/campus/home").then(setHome).catch((e) => setError(e.message));
    apiFetch<any[]>("/orders").then((d) => setOrders(d.slice(0, 4))).catch(() => {});
    apiFetch<any[]>("/feedback/pending-orders").then(setPendingReviews).catch(() => {});
  }, []);

  useEffect(() => {
    const h = new Date().getHours();
    if (h < 11) setMealTab("breakfast");
    else if (h < 16) setMealTab("lunch");
    else if (h < 19) setMealTab("snacks");
    else setMealTab("dinner");
    load();
  }, [load]);

  const voteOnHome = async (pollId: string, optionId: string) => {
    setError(""); setMsg("");
    try {
      await apiFetch(`/polls/${pollId}/vote`, { method: "POST", body: JSON.stringify({ option_ids: [optionId] }) });
      setMsg("Vote recorded in MenuVote!");
      load();
    } catch (e: any) { setError(e.message); }
  };

  const joinGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(""); setMsg("");
    try {
      const g = await apiFetch<any>(`/groups/${joinCode.trim().toUpperCase()}/join`, { method: "POST" });
      setJoinCode("");
      setMsg(`Joined GroupBite ${g.invite_code}!`);
      load();
    } catch (e: any) { setError(e.message); }
  };

  const menuItems = home?.todays_menu?.[mealTab] || [];
  const poll = home?.active_poll;
  const pollTotal = poll?.options?.reduce((s: number, o: any) => s + o.vote_count, 0) || 0;

  return (
    <RequireAuth roles={["student"]}>
      <AppShell
        title={`Welcome, ${user?.full_name?.split(" ")[0] || "Student"}`}
        subtitle={home?.college?.name ? `${home.college.name} · ${home.campus?.name || ""}` : "Your Campus Food Control Centre"}
      >
        {error && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        {msg && <div className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">{msg}</div>}

        {pendingReviews.length > 0 && (
          <div className="mb-5 card border-brand-200 bg-gradient-to-r from-brand-50 to-white p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-sm font-semibold text-ink">
                How was your {pendingReviews[0].items?.map((i: any) => i.item_name).slice(0, 2).join(", ")} from {pendingReviews[0].vendor_name}?
              </div>
              <div className="text-xs text-gray-600">
                Fill out your personalized order feedback form ({pendingReviews.length} pending).
              </div>
            </div>
            <Link href={`/feedback?orderId=${pendingReviews[0].id}`} className="btn-primary shrink-0">Rate your order</Link>
          </div>
        )}

        {/* Quick Module Launcher + SmartQueue Live Summary */}
        <div className="grid gap-4 lg:grid-cols-3 mb-6">
          <div className="card p-5 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <div className="text-xs uppercase tracking-wide text-gray-400 font-semibold">CampusPass Modules</div>
                <div className="text-lg font-semibold text-ink">{home?.campus?.name || "Your campus"}</div>
              </div>
              <span className="badge bg-brand-50 text-brand-700">{home?.vendor_count ?? 0} approved vendors</span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                { href: "/vendors", label: "FoodDiscovery", icon: UtensilsCrossed, desc: "Browse canteens" },
                { href: "/budget", label: "BudgetBite", icon: Wallet, desc: "Deals & combos" },
                { href: "/menu-weekly", label: "MenuFlex", icon: Clock3, desc: "Weekly calendar" },
                { href: "/polls", label: "MenuVote", icon: Vote, desc: "Vote & suggest" },
                { href: "/feedback", label: "FoodVoice", icon: MessageSquare, desc: "Order feedback" },
                { href: "/groups", label: "GroupBite", icon: Users, desc: "Order together" },
              ].map((a) => (
                <Link key={a.href} href={a.href} className="rounded-xl border border-gray-100 p-3.5 hover:border-brand-200 hover:bg-brand-50/40 transition-colors">
                  <a.icon className="text-brand" size={19} />
                  <div className="mt-2.5 font-medium text-sm text-gray-900">{a.label}</div>
                  <div className="text-xs text-gray-500">{a.desc}</div>
                </Link>
              ))}
            </div>
          </div>

          {/* D. SmartQueue Indicator */}
          <div className="card p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-semibold text-ink flex items-center gap-1.5"><Timer size={16} className="text-brand" /> SmartQueue wait times</h2>
                <Link href="/orders" className="text-xs text-brand hover:underline">My orders</Link>
              </div>
              <div className="space-y-2.5">
                {(home?.featured_vendors || []).slice(0, 5).map((v: any) => (
                  <Link key={v.id} href={`/vendors/${v.id}`} className="flex items-center justify-between rounded-lg border border-gray-100 px-3 py-2 text-sm hover:bg-gray-50">
                    <span className="font-medium text-ink truncate pr-2">{v.name}</span>
                    <span className={`badge shrink-0 ${v.queue_status === "Fast" ? "bg-green-50 text-green-700" : v.queue_status === "Moderate" ? "bg-amber-50 text-amber-700" : "bg-red-50 text-red-700"}`}>
                      {v.queue_status === "Busy" ? `Busy (${v.est_wait_mins}m)` : `~${v.est_wait_mins} mins`}
                    </span>
                  </Link>
                ))}
                {(!home?.featured_vendors || home.featured_vendors.length === 0) && (
                  <div className="text-xs text-gray-500">No live vendor queues yet.</div>
                )}
              </div>
            </div>
            <Link href="/vendors" className="btn-primary mt-4 w-full">Order food</Link>
          </div>
        </div>

        {/* A. Today's Campus Menu */}
        <div className="card p-5 mb-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
            <div>
              <h2 className="font-semibold text-ink">Today&apos;s campus menu</h2>
              <p className="text-xs text-gray-500">Live items currently available across campus canteens</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {MEALS.map((m) => (
                <button
                  key={m.key}
                  onClick={() => setMealTab(m.key)}
                  className={`rounded-full px-3 py-1 text-xs font-medium ${mealTab === m.key ? "bg-brand text-white" : "bg-gray-100 text-gray-700 hover:bg-brand-50"}`}
                >
                  {m.label} ({(home?.todays_menu?.[m.key] || []).length})
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {menuItems.slice(0, 8).map((it: any) => (
              <Link key={it.id} href={`/vendors/${it.vendor_id}`} className="flex items-center gap-3 rounded-xl border border-gray-100 p-2.5 hover:border-brand-200 transition-colors">
                <div className="h-14 w-16 shrink-0 overflow-hidden rounded-lg bg-gray-100">
                  {it.image_url ? (
                    <img src={assetUrl(it.image_url)} alt={it.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-xs text-gray-400">Food</div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-sm text-ink truncate">{it.name}</div>
                  <div className="text-xs text-gray-500 truncate">{it.vendor_name}</div>
                  <div className="mt-0.5 flex items-center gap-2 text-xs">
                    <span className="font-semibold text-brand">{formatPaise(it.price_paise)}</span>
                    <span className={it.is_veg ? "text-green-600" : "text-red-600"}>{it.is_veg ? "● Veg" : "● Non-veg"}</span>
                  </div>
                </div>
              </Link>
            ))}
            {menuItems.length === 0 && <div className="text-sm text-gray-500 col-span-full">No items listed for this meal category right now.</div>}
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2 mb-6">
          {/* B. Available Vendors */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-ink">Available campus vendors</h2>
              <Link href="/vendors" className="text-sm text-brand hover:underline">Explore all</Link>
            </div>
            <div className="space-y-3">
              {(home?.featured_vendors || []).map((v: any) => (
                <Link key={v.id} href={`/vendors/${v.id}`} className="flex items-center justify-between rounded-xl border border-gray-100 p-3 hover:border-brand-200">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-brand-50">
                      {v.image_url ? <img src={assetUrl(v.image_url)} alt={v.name} className="h-full w-full object-cover" /> : null}
                    </div>
                    <div className="min-w-0">
                      <div className="font-medium text-ink truncate">{v.name}</div>
                      <div className="text-xs text-gray-500">
                        {v.cuisine_type || "Campus vendor"} {v.opening_time ? `· ${v.opening_time}–${v.closing_time}` : ""}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    {v.avg_rating && (
                      <div className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600">
                        <Star size={12} className="fill-amber-400 text-amber-400" /> {v.avg_rating}
                      </div>
                    )}
                    <div className="text-[11px] text-gray-500">~{v.est_wait_mins ?? 5}m wait</div>
                  </div>
                </Link>
              ))}
            </div>
          </div>

          {/* C. BudgetBite Deals */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-ink">BudgetBite deals (₹60 &amp; under)</h2>
              <Link href="/budget" className="text-sm text-brand hover:underline">Find combos</Link>
            </div>
            <div className="space-y-2.5">
              {(home?.budget_deals || []).map((d: any) => (
                <Link key={d.id} href={`/vendors/${d.vendor_id}`} className="flex items-center justify-between rounded-xl border border-gray-100 p-3 hover:border-brand-200">
                  <div>
                    <div className="font-medium text-sm text-ink">{d.name}</div>
                    <div className="text-xs text-gray-500">{d.vendor_name} · {d.category} · {d.is_veg ? "Veg" : "Non-veg"}</div>
                  </div>
                  <span className="font-semibold text-brand">{formatPaise(d.price_paise)}</span>
                </Link>
              ))}
              {(!home?.budget_deals || home.budget_deals.length === 0) && (
                <div className="text-sm text-gray-500">Check BudgetBite for meals within your budget.</div>
              )}
            </div>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* E. Active MenuVote Poll */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold text-ink">Active MenuVote poll</h2>
              <Link href="/polls" className="text-xs text-brand hover:underline">All polls</Link>
            </div>
            {poll ? (
              <div className="space-y-3">
                <div className="font-medium text-sm text-ink">{poll.title}</div>
                <div className="space-y-2">
                  {(poll.options || []).slice(0, 4).map((o: any) => {
                    const pct = pollTotal ? Math.round((o.vote_count / pollTotal) * 100) : 0;
                    const voted = poll.my_votes?.includes(o.id);
                    return (
                      <div key={o.id} className="rounded-lg border border-gray-100 p-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-gray-800">{o.label}</span>
                          {poll.status === "open" ? (
                            <button onClick={() => voteOnHome(poll.id, o.id)} className="text-brand font-semibold hover:underline">
                              {voted ? "Voted ✓" : "Vote"}
                            </button>
                          ) : (
                            <span className="text-gray-500">{pct}%</span>
                          )}
                        </div>
                        <div className="mt-1.5 h-1.5 rounded-full bg-gray-100">
                          <div className="h-1.5 rounded-full bg-brand" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="text-sm text-gray-500">No active menu poll right now. <Link href="/polls" className="text-brand hover:underline">Suggest a dish</Link></div>
            )}
          </div>

          {/* F. GroupBite Invitations / Active Groups */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold text-ink">GroupBite orders</h2>
              <Link href="/groups" className="text-xs text-brand hover:underline">Create / view</Link>
            </div>
            <form onSubmit={joinGroup} className="flex gap-2 mb-3">
              <input className="input py-1.5 text-xs font-mono" placeholder="Enter invite code..." value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} />
              <button className="btn-secondary px-3 py-1.5 text-xs" disabled={!joinCode.trim()}>Join</button>
            </form>
            <div className="space-y-2">
              {(home?.active_groups || []).map((g: any) => (
                <Link key={g.id} href={`/groups/${g.id}`} className="block rounded-lg border border-gray-100 p-2.5 text-xs hover:border-brand-200">
                  <div className="flex items-center justify-between font-medium text-ink">
                    <span>{g.group_name || `Group ${g.invite_code}`}</span>
                    <span className="font-mono text-brand">{g.invite_code}</span>
                  </div>
                  <div className="text-gray-500 mt-0.5">{g.vendor_name} · {g.member_count} member{g.member_count > 1 ? "s" : ""}</div>
                </Link>
              ))}
              {(!home?.active_groups || home.active_groups.length === 0) && (
                <div className="text-xs text-gray-500">No open group carts. Start one with friends to combine orders!</div>
              )}
            </div>
          </div>

          {/* Recent Orders */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold text-ink">Recent orders</h2>
              <Link href="/orders" className="text-xs text-brand hover:underline">All orders</Link>
            </div>
            <div className="space-y-2">
              {orders.map((o) => (
                <Link key={o.id} href={`/orders/${o.id}`} className="flex items-center justify-between rounded-lg border border-gray-100 p-2.5 text-xs hover:bg-gray-50">
                  <div>
                    <div className="font-medium text-gray-900">{o.vendor_name || "Order"} <span className="font-mono text-gray-400">#{o.pickup_token}</span></div>
                    <div className="text-gray-500 mt-0.5">{formatPaise(o.total_paise)}</div>
                  </div>
                  <span className={`badge ${statusColor(o.status)}`}>{o.status}</span>
                </Link>
              ))}
              {orders.length === 0 && <div className="text-xs text-gray-500">No orders yet.</div>}
            </div>
          </div>
        </div>
      </AppShell>
    </RequireAuth>
  );
}
