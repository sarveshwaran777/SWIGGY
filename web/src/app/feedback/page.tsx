"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { StarRating } from "@/components/StarRating";
import { apiFetch, apiUpload, assetUrl, formatPaise, statusColor } from "@/lib/api";
import { CheckCircle2, ClipboardList, RotateCcw, Sparkles, UtensilsCrossed } from "lucide-react";

type PendingOrderItem = {
  id: string;
  menu_item_id: string;
  item_name: string;
  quantity: number;
  unit_price_paise: number;
  line_total_paise: number;
  image_url?: string | null;
  category?: string;
  is_veg?: boolean;
};

type PendingOrder = {
  id: string;
  order_number?: string | null;
  pickup_token: string;
  vendor_id: string;
  vendor_name: string;
  status: string;
  total_paise: number;
  pickup_slot?: { slot_date: string; start_time: string; end_time: string } | null;
  notes?: string | null;
  created_at: string;
  items: PendingOrderItem[];
};

type ItemFormDraft = {
  rating: number | null;
  tags: string[];
  would_reorder: string;
  comment: string;
};

const PICKUP_OPTIONS = [
  "Ready right on time",
  "Slight delay (5–10 mins)",
  "Long wait (10+ mins)",
  "Had to remind at counter",
];

const ACCURACY_OPTIONS = [
  "Yes, 100% accurate",
  "Minor mistake (e.g. note missed)",
  "Wrong or missing item",
];

const REORDER_OPTIONS = ["Yes, definitely", "Maybe", "No"];
const RECOMMEND_OPTIONS = ["Yes", "Maybe", "No"];

const GRID_ASPECTS = [
  { key: "rating_taste", label: "Taste & flavour" },
  { key: "rating_freshness", label: "Freshness & temperature" },
  { key: "rating_hygiene", label: "Hygiene & packaging" },
  { key: "rating_quantity", label: "Portion / quantity" },
  { key: "rating_price", label: "Value for money" },
] as const;

function optionsForItem(it: PendingOrderItem): { prompt: string; choices: string[] } {
  const isBeverage =
    it.category === "beverage" ||
    /\b(chai|tea|coffee|juice|shake|lassi|drink|soda|milk)\b/i.test(it.item_name);
  if (isBeverage) {
    return {
      prompt: `What did you notice about ${it.item_name}?`,
      choices: [
        "Right temperature",
        "Balanced sweetness & flavour",
        "Freshly prepared",
        "Clean cup / no spill",
        "Too sweet or watery",
        "Lukewarm / cold",
      ],
    };
  }
  return {
    prompt: `What stood out about your ${it.item_name}?`,
    choices: [
      "Served hot & fresh",
      "Authentic taste",
      "Generous portion",
      "Neat packaging",
      "Too spicy or salty",
      "Cold / stale",
      "Less quantity than expected",
      "Too oily",
    ],
  };
}

export default function FeedbackPage() {
  const [tab, setTab] = useState<"form" | "responses" | "general">("form");
  const [pendingOrders, setPendingOrders] = useState<PendingOrder[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [mine, setMine] = useState<any[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [requestedOrderId, setRequestedOrderId] = useState<string | null>(null);

  // Google-Form answers for selectedOrder
  const [overallRating, setOverallRating] = useState<number | null>(null);
  const [pickupExperience, setPickupExperience] = useState("");
  const [gridRatings, setGridRatings] = useState<Record<string, number>>({});
  const [itemDrafts, setItemDrafts] = useState<Record<string, ItemFormDraft>>({});
  const [orderAccuracy, setOrderAccuracy] = useState("");
  const [wouldRecommend, setWouldRecommend] = useState("");
  const [category, setCategory] = useState("general");
  const [comment, setComment] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [isPrivateFollowup, setIsPrivateFollowup] = useState(false);
  const [imageUrl, setImageUrl] = useState<string>("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // General form state
  const [genForm, setGenForm] = useState({
    vendor_id: "",
    category: "general",
    rating_overall: 5,
    comment: "",
    is_anonymous: false,
  });

  const [submitting, setSubmitting] = useState(false);
  const [submittedRecord, setSubmittedRecord] = useState<any | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const oid = new URLSearchParams(window.location.search).get("orderId");
      if (oid) setRequestedOrderId(oid);
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const [po, v, mf] = await Promise.all([
        apiFetch<PendingOrder[]>("/feedback/pending-orders").catch(() => []),
        apiFetch<any[]>("/vendors").catch(() => []),
        apiFetch<any[]>("/feedback/mine").catch(() => []),
      ]);
      setPendingOrders(po);
      setVendors(v);
      setMine(mf);
      setSelectedOrderId((prev) => {
        if (requestedOrderId && po.some((o) => o.id === requestedOrderId)) return requestedOrderId;
        if (prev && po.some((o) => o.id === prev)) return prev;
        return po[0]?.id || "";
      });
    } catch {
      // ignore initial errors
    }
  }, [requestedOrderId]);

  useEffect(() => { load(); }, [load]);

  const selectedOrder = pendingOrders.find((o) => o.id === selectedOrderId) || null;

  const resetOrderForm = useCallback((order: PendingOrder | null) => {
    setOverallRating(null);
    setPickupExperience("");
    setGridRatings({});
    setOrderAccuracy("");
    setWouldRecommend("");
    setCategory("general");
    setComment("");
    setIsAnonymous(false);
    setIsPrivateFollowup(false);
    setImageUrl("");
    setErr("");
    if (!order) {
      setItemDrafts({});
      return;
    }
    const drafts: Record<string, ItemFormDraft> = {};
    for (const it of order.items) {
      drafts[it.id] = { rating: null, tags: [], would_reorder: "", comment: "" };
    }
    setItemDrafts(drafts);
  }, []);

  useEffect(() => {
    resetOrderForm(selectedOrder);
  }, [selectedOrder?.id, resetOrderForm]);

  const progress = useMemo(() => {
    if (!selectedOrder) return { done: 0, total: 0 };
    const requiredChecks = [
      overallRating !== null,
      Boolean(pickupExperience),
      GRID_ASPECTS.every((a) => typeof gridRatings[a.key] === "number"),
      ...selectedOrder.items.map((it) => itemDrafts[it.id]?.rating !== null),
      ...selectedOrder.items.map((it) => Boolean(itemDrafts[it.id]?.would_reorder)),
      Boolean(orderAccuracy),
      Boolean(wouldRecommend),
    ];
    return { done: requiredChecks.filter(Boolean).length, total: requiredChecks.length };
  }, [selectedOrder, overallRating, pickupExperience, gridRatings, itemDrafts, orderAccuracy, wouldRecommend]);

  const setItemField = <K extends keyof ItemFormDraft>(id: string, key: K, val: ItemFormDraft[K]) => {
    setItemDrafts((prev) => ({
      ...prev,
      [id]: { ...(prev[id] || { rating: null, tags: [], would_reorder: "", comment: "" }), [key]: val },
    }));
  };

  const toggleItemTag = (id: string, tag: string) => {
    setItemDrafts((prev) => {
      const cur = prev[id] || { rating: null, tags: [], would_reorder: "", comment: "" };
      const has = cur.tags.includes(tag);
      return { ...prev, [id]: { ...cur, tags: has ? cur.tags.filter((t) => t !== tag) : [...cur.tags, tag] } };
    });
  };

  const submitOrderForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setErr(""); setMsg("");

    // Validate required Google-Form questions
    if (!overallRating) { setErr("Please answer Question 1 (Overall satisfaction)."); return; }
    if (!pickupExperience) { setErr("Please answer Question 2 (Pickup timing)."); return; }
    if (!GRID_ASPECTS.every((a) => typeof gridRatings[a.key] === "number")) {
      setErr("Please rate every row in Question 3 (Order quality grid).");
      return;
    }
    for (const it of selectedOrder.items) {
      const d = itemDrafts[it.id];
      if (!d?.rating) { setErr(`Please rate your ${it.item_name} (1–5).`); return; }
      if (!d?.would_reorder) { setErr(`Please answer whether you would order ${it.item_name} again.`); return; }
    }
    if (!orderAccuracy) { setErr("Please answer whether everything matched what you ordered."); return; }
    if (!wouldRecommend) { setErr("Please answer whether you would recommend this vendor."); return; }

    const slotQ = selectedOrder.pickup_slot
      ? `Pickup timing for ${selectedOrder.pickup_slot.start_time}–${selectedOrder.pickup_slot.end_time} slot`
      : `Preparation & pickup waiting time at ${selectedOrder.vendor_name}`;

    const formAnswers: { question: string; answer: string }[] = [
      { question: `Overall satisfaction with order ${selectedOrder.order_number || selectedOrder.pickup_token}`, answer: `${overallRating} / 5` },
      { question: slotQ, answer: pickupExperience },
      {
        question: "Order quality breakdown",
        answer: GRID_ASPECTS.map((a) => `${a.label}: ${gridRatings[a.key]}/5`).join(" · "),
      },
      ...selectedOrder.items.flatMap((it) => {
        const d = itemDrafts[it.id];
        const rows = [
          { question: `${it.item_name} (×${it.quantity}) rating`, answer: `${d.rating}/5${d.tags.length ? ` — ${d.tags.join(", ")}` : ""}` },
          { question: `Would order ${it.item_name} again?`, answer: d.would_reorder },
        ];
        if (d.comment.trim()) rows.push({ question: `Note on ${it.item_name}`, answer: d.comment.trim() });
        return rows;
      }),
      { question: "Did everything match what you ordered?", answer: orderAccuracy },
      { question: `Would recommend ${selectedOrder.vendor_name}?`, answer: wouldRecommend },
    ];

    setSubmitting(true);
    try {
      const saved = await apiFetch<any>("/feedback", {
        method: "POST",
        body: JSON.stringify({
          order_id: selectedOrder.id,
          vendor_id: selectedOrder.vendor_id,
          is_anonymous: isAnonymous,
          category,
          rating_overall: overallRating,
          rating_taste: gridRatings.rating_taste,
          rating_freshness: gridRatings.rating_freshness,
          rating_hygiene: gridRatings.rating_hygiene,
          rating_quantity: gridRatings.rating_quantity,
          rating_price: gridRatings.rating_price,
          comment: comment.trim() || null,
          image_url: imageUrl || null,
          is_private_followup: isPrivateFollowup,
          pickup_experience: pickupExperience,
          order_accuracy: orderAccuracy,
          would_recommend: wouldRecommend,
          form_answers: formAnswers,
          items: selectedOrder.items.map((it) => {
            const d = itemDrafts[it.id];
            return {
              order_item_id: it.id,
              menu_item_id: it.menu_item_id,
              rating: d.rating,
              tags: d.tags,
              would_reorder: d.would_reorder,
              comment: d.comment.trim() || null,
            };
          }),
        }),
      });
      setSubmittedRecord(saved);
      setRequestedOrderId(null);
      await load();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e: any) {
      setErr(e.message || "Could not submit form");
    } finally {
      setSubmitting(false);
    }
  };

  const submitGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setMsg(""); setSubmitting(true);
    try {
      await apiFetch("/feedback", {
        method: "POST",
        body: JSON.stringify({
          ...genForm,
          vendor_id: genForm.vendor_id || null,
          rating_overall: Number(genForm.rating_overall),
          comment: genForm.comment.trim() || null,
        }),
      });
      setMsg("Your response has been recorded.");
      setGenForm({ vendor_id: "", category: "general", rating_overall: 5, comment: "", is_anonymous: false });
      await load();
    } catch (e: any) {
      setErr(e.message || "Could not submit feedback");
    } finally {
      setSubmitting(false);
    }
  };

  const alreadyReviewedRequested = requestedOrderId ? mine.find((f) => f.order_id === requestedOrderId) : null;

  return (
    <RequireAuth roles={["student"]}>
      <AppShell title="FoodVoice · Order Feedback Form" subtitle="Structured form tailored to the exact items you ordered">
        <div className="mx-auto max-w-3xl">
          {/* Navigation pills */}
          <div className="mb-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => { setTab("form"); setSubmittedRecord(null); }}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ${tab === "form" ? "bg-brand text-white shadow-sm" : "bg-white border border-gray-200 text-gray-700 hover:bg-brand-50"}`}
            >
              Order feedback form ({pendingOrders.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("responses")}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ${tab === "responses" ? "bg-brand text-white shadow-sm" : "bg-white border border-gray-200 text-gray-700 hover:bg-brand-50"}`}
            >
              My responses ({mine.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("general")}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ${tab === "general" ? "bg-brand text-white shadow-sm" : "bg-white border border-gray-200 text-gray-700 hover:bg-brand-50"}`}
            >
              General feedback
            </button>
          </div>

          {err && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">{err}</div>}
          {msg && <div className="mb-4 rounded-xl border border-green-200 bg-green-50 p-3.5 text-sm text-green-700">{msg}</div>}

          {tab === "form" && (
            <>
              {submittedRecord ? (
                <div className="card overflow-hidden border-t-8 border-t-brand p-6 space-y-4">
                  <div className="flex items-center gap-2 text-green-700 font-semibold text-lg">
                    <CheckCircle2 size={22} /> Your response has been recorded
                  </div>
                  <p className="text-sm text-gray-600">
                    Thank you for reviewing order <span className="font-mono font-semibold text-ink">{submittedRecord.order_number}</span> from <strong>{submittedRecord.vendor_name}</strong>. Your item-by-item feedback was sent directly to the canteen.
                  </p>
                  <div className="rounded-xl bg-gray-50 p-4 space-y-1.5 text-xs">
                    {submittedRecord.items?.map((it: any) => (
                      <div key={it.id} className="flex items-center justify-between gap-2">
                        <span className="font-medium text-ink">{it.quantity}× {it.item_name}</span>
                        <span className="text-gray-600">{it.rating}/5 ★ {it.would_reorder ? `· Reorder: ${it.would_reorder}` : ""}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2">
                    {pendingOrders.length > 0 && (
                      <button type="button" onClick={() => setSubmittedRecord(null)} className="btn-primary">
                        Review next order ({pendingOrders.length})
                      </button>
                    )}
                    <button type="button" onClick={() => { setSubmittedRecord(null); setTab("responses"); }} className="btn-secondary">
                      View my responses
                    </button>
                    <Link href={`/orders/${submittedRecord.order_id}`} className="btn-ghost">Back to order</Link>
                  </div>
                </div>
              ) : (
                <>
                  {alreadyReviewedRequested && (
                    <div className="mb-4 card border-green-200 bg-green-50/50 p-4 text-sm text-green-800 flex items-center justify-between gap-3">
                      <span>Order <span className="font-mono font-semibold">{alreadyReviewedRequested.order_number}</span> has already been reviewed.</span>
                      <button type="button" onClick={() => setTab("responses")} className="text-brand font-medium hover:underline">View response</button>
                    </div>
                  )}

                  {pendingOrders.length > 0 ? (
                    <div className="space-y-4">
                      {/* Order Switcher when multiple orders are pending */}
                      {pendingOrders.length > 1 && (
                        <div className="card p-4">
                          <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2.5">Choose which order to fill a form for</div>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {pendingOrders.map((o) => {
                              const active = o.id === selectedOrder?.id;
                              return (
                                <button
                                  key={o.id}
                                  type="button"
                                  onClick={() => setSelectedOrderId(o.id)}
                                  className={`text-left rounded-xl border p-3 transition-colors ${active ? "border-brand bg-brand-50/70 ring-1 ring-brand/30" : "border-gray-200 hover:border-brand-200"}`}
                                >
                                  <div className="flex items-center justify-between text-sm font-semibold text-ink">
                                    <span>{o.vendor_name}</span>
                                    <span className="font-mono text-[11px] text-gray-500">{o.order_number || o.pickup_token}</span>
                                  </div>
                                  <div className="mt-0.5 text-xs text-gray-600 line-clamp-1">{o.items.map((i) => `${i.quantity}× ${i.item_name}`).join(", ")}</div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {selectedOrder && (
                        <form onSubmit={submitOrderForm} className="space-y-4">
                          {/* Google Form Header Card */}
                          <div className="card overflow-hidden border-t-8 border-t-brand p-6 space-y-3">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand uppercase tracking-wide">
                                  <Sparkles size={13} /> Personalized Order Feedback Form
                                </div>
                                <h2 className="mt-1 text-2xl font-semibold text-ink">
                                  {selectedOrder.vendor_name} · Order Feedback
                                </h2>
                              </div>
                              <span className={`badge ${statusColor(selectedOrder.status)}`}>{selectedOrder.status}</span>
                            </div>
                            <p className="text-sm text-gray-600">
                              Order <span className="font-mono font-medium text-ink">{selectedOrder.order_number || selectedOrder.pickup_token}</span> placed on {new Date(selectedOrder.created_at).toLocaleString()} · Total <strong>{formatPaise(selectedOrder.total_paise)}</strong>
                              {selectedOrder.pickup_slot && ` · Slot ${selectedOrder.pickup_slot.start_time}–${selectedOrder.pickup_slot.end_time}`}
                            </p>
                            <div className="flex flex-wrap gap-2 pt-1">
                              {selectedOrder.items.map((it) => (
                                <span key={it.id} className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-700 border border-brand-100">
                                  {it.quantity}× {it.item_name}
                                </span>
                              ))}
                            </div>
                            <div className="pt-2 border-t border-gray-100 flex items-center justify-between gap-4 text-xs text-gray-500">
                              <span><span className="text-red-600 font-semibold">*</span> Indicates required question</span>
                              <span>{progress.done} of {progress.total} required answered</span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                              <div
                                className="h-full bg-brand transition-all duration-300"
                                style={{ width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%` }}
                              />
                            </div>
                          </div>

                          {/* Q1: Linear scale 1-5 */}
                          <div className="card p-6 border-l-4 border-l-brand/70 space-y-4">
                            <div className="text-base font-medium text-ink">
                              1. Overall, how satisfied were you with order <span className="font-mono">{selectedOrder.order_number || selectedOrder.pickup_token}</span> from {selectedOrder.vendor_name}? <span className="text-red-600">*</span>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                              <span className="text-xs text-gray-500">Very dissatisfied</span>
                              <div className="flex items-center gap-3 sm:gap-5">
                                {[1, 2, 3, 4, 5].map((n) => (
                                  <label key={n} className="flex flex-col items-center gap-1.5 cursor-pointer">
                                    <span className="text-xs font-medium text-gray-700">{n}</span>
                                    <input
                                      type="radio"
                                      name="overall_rating"
                                      checked={overallRating === n}
                                      onChange={() => setOverallRating(n)}
                                      className="h-4 w-4 accent-[#FC8019]"
                                    />
                                  </label>
                                ))}
                              </div>
                              <span className="text-xs text-gray-500">Very satisfied</span>
                            </div>
                          </div>

                          {/* Q2: Pickup slot / waiting time */}
                          <div className="card p-6 space-y-3">
                            <div className="text-base font-medium text-ink">
                              2. {selectedOrder.pickup_slot
                                ? `How was the pickup timing for your ${selectedOrder.pickup_slot.start_time}–${selectedOrder.pickup_slot.end_time} slot?`
                                : `How was the preparation & pickup wait time at ${selectedOrder.vendor_name}?`}{" "}
                              <span className="text-red-600">*</span>
                            </div>
                            <div className="space-y-2 pt-1">
                              {PICKUP_OPTIONS.map((opt) => (
                                <label key={opt} className={`flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm cursor-pointer transition-colors ${pickupExperience === opt ? "border-brand bg-brand-50/50 text-ink font-medium" : "border-gray-100 hover:bg-gray-50 text-gray-700"}`}>
                                  <input
                                    type="radio"
                                    name="pickup_exp"
                                    checked={pickupExperience === opt}
                                    onChange={() => setPickupExperience(opt)}
                                    className="h-4 w-4 accent-[#FC8019]"
                                  />
                                  <span>{opt}</span>
                                </label>
                              ))}
                            </div>
                          </div>

                          {/* Q3: Multiple choice grid */}
                          <div className="card p-6 space-y-4 overflow-x-auto">
                            <div>
                              <div className="text-base font-medium text-ink">
                                3. Rate each aspect of your order from {selectedOrder.vendor_name} <span className="text-red-600">*</span>
                              </div>
                              <div className="text-xs text-gray-500 mt-0.5">Select one rating per row (1 = Poor, 5 = Excellent)</div>
                            </div>
                            <table className="w-full min-w-[440px] text-sm">
                              <thead>
                                <tr className="text-center text-xs text-gray-500 border-b border-gray-100">
                                  <th className="py-2 text-left font-medium">Aspect</th>
                                  {[1, 2, 3, 4, 5].map((n) => (
                                    <th key={n} className="py-2 px-2 font-medium">{n}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {GRID_ASPECTS.map((row) => (
                                  <tr key={row.key} className="border-b border-gray-50 last:border-0">
                                    <td className="py-3 pr-3 font-medium text-gray-800">{row.label}</td>
                                    {[1, 2, 3, 4, 5].map((n) => (
                                      <td key={n} className="py-3 text-center">
                                        <input
                                          type="radio"
                                          name={row.key}
                                          aria-label={`${row.label} ${n}`}
                                          checked={gridRatings[row.key] === n}
                                          onChange={() => setGridRatings((g) => ({ ...g, [row.key]: n }))}
                                          className="h-4 w-4 accent-[#FC8019] cursor-pointer"
                                        />
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          {/* Section 2 Header */}
                          <div className="card overflow-hidden border-l-4 border-l-brand bg-brand-50/40 px-6 py-4">
                            <div className="text-xs font-semibold uppercase tracking-wide text-brand">Section 2 of 3 · Ordered Items</div>
                            <div className="text-lg font-semibold text-ink">Questions specific to what you ordered</div>
                            <div className="text-xs text-gray-600 mt-0.5">Each dish below has questions tailored to that item.</div>
                          </div>

                          {/* Per-item Google-Form Question Cards */}
                          {selectedOrder.items.map((it, idx) => {
                            const draft = itemDrafts[it.id] || { rating: null, tags: [], would_reorder: "", comment: "" };
                            const qSpec = optionsForItem(it);
                            const qNum = 4 + idx;
                            return (
                              <div key={it.id} className="card p-6 space-y-5">
                                <div className="flex items-center gap-3 border-b border-gray-100 pb-4">
                                  <div className="h-14 w-16 shrink-0 overflow-hidden rounded-lg bg-gray-100">
                                    {it.image_url ? (
                                      <img src={assetUrl(it.image_url)} alt={it.item_name} className="h-full w-full object-cover" />
                                    ) : (
                                      <div className="flex h-full w-full items-center justify-center text-gray-400">
                                        <UtensilsCrossed size={16} />
                                      </div>
                                    )}
                                  </div>
                                  <div>
                                    <div className="font-semibold text-ink">
                                      Item {idx + 1}: {it.item_name} <span className="text-brand font-mono text-sm">×{it.quantity}</span>
                                    </div>
                                    <div className="text-xs text-gray-500 capitalize">
                                      {it.category || "Menu item"} · {formatPaise(it.line_total_paise)}
                                    </div>
                                  </div>
                                </div>

                                {/* Item Linear Scale */}
                                <div className="space-y-2.5">
                                  <div className="text-sm font-medium text-ink">
                                    {qNum}a. How would you rate your <strong>{it.item_name}</strong>? <span className="text-red-600">*</span>
                                  </div>
                                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                    <span className="text-xs text-gray-500">Disappointing</span>
                                    <div className="flex items-center gap-3 sm:gap-5">
                                      {[1, 2, 3, 4, 5].map((n) => (
                                        <label key={n} className="flex flex-col items-center gap-1 cursor-pointer">
                                          <span className="text-xs font-medium text-gray-700">{n}</span>
                                          <input
                                            type="radio"
                                            name={`item_rate_${it.id}`}
                                            checked={draft.rating === n}
                                            onChange={() => setItemField(it.id, "rating", n)}
                                            className="h-4 w-4 accent-[#FC8019]"
                                          />
                                        </label>
                                      ))}
                                    </div>
                                    <span className="text-xs text-gray-500">Outstanding</span>
                                  </div>
                                </div>

                                {/* Item Checkboxes */}
                                <div className="space-y-2">
                                  <div className="text-sm font-medium text-ink">{qNum}b. {qSpec.prompt} <span className="text-xs font-normal text-gray-400">(Select all that apply)</span></div>
                                  <div className="grid gap-2 sm:grid-cols-2">
                                    {qSpec.choices.map((choice) => {
                                      const checked = draft.tags.includes(choice);
                                      return (
                                        <label key={choice} className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-xs cursor-pointer transition-colors ${checked ? "border-brand bg-brand-50/50 text-ink font-medium" : "border-gray-100 hover:bg-gray-50 text-gray-700"}`}>
                                          <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() => toggleItemTag(it.id, choice)}
                                            className="h-3.5 w-3.5 accent-[#FC8019]"
                                          />
                                          <span>{choice}</span>
                                        </label>
                                      );
                                    })}
                                  </div>
                                </div>

                                {/* Item Reorder Radio */}
                                <div className="space-y-2">
                                  <div className="text-sm font-medium text-ink">
                                    {qNum}c. Would you order <strong>{it.item_name}</strong> again? <span className="text-red-600">*</span>
                                  </div>
                                  <div className="flex flex-wrap gap-2">
                                    {REORDER_OPTIONS.map((opt) => (
                                      <label key={opt} className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs cursor-pointer ${draft.would_reorder === opt ? "border-brand bg-brand-50 text-ink font-medium" : "border-gray-200 hover:bg-gray-50 text-gray-700"}`}>
                                        <input
                                          type="radio"
                                          name={`reorder_${it.id}`}
                                          checked={draft.would_reorder === opt}
                                          onChange={() => setItemField(it.id, "would_reorder", opt)}
                                          className="h-3.5 w-3.5 accent-[#FC8019]"
                                        />
                                        <span>{opt}</span>
                                      </label>
                                    ))}
                                  </div>
                                </div>

                                {/* Short answer line */}
                                <div>
                                  <label className="block text-sm font-medium text-ink mb-1.5">
                                    {qNum}d. Specific note about {it.item_name} (Optional)
                                  </label>
                                  <input
                                    className="w-full border-b border-gray-200 bg-transparent py-2 text-sm outline-none focus:border-brand"
                                    placeholder="Your answer"
                                    value={draft.comment}
                                    onChange={(e) => setItemField(it.id, "comment", e.target.value)}
                                  />
                                </div>
                              </div>
                            );
                          })}

                          {/* Section 3 Header */}
                          <div className="card overflow-hidden border-l-4 border-l-brand bg-brand-50/40 px-6 py-4">
                            <div className="text-xs font-semibold uppercase tracking-wide text-brand">Section 3 of 3 · Accuracy & Wrap-up</div>
                            <div className="text-lg font-semibold text-ink">Final details</div>
                          </div>

                          {/* Accuracy Radio */}
                          <div className="card p-6 space-y-3">
                            <div className="text-base font-medium text-ink">
                              {4 + selectedOrder.items.length}. Did everything match what you ordered{selectedOrder.notes ? ` (including your note "${selectedOrder.notes}")` : ""}? <span className="text-red-600">*</span>
                            </div>
                            <div className="space-y-2">
                              {ACCURACY_OPTIONS.map((opt) => (
                                <label key={opt} className={`flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm cursor-pointer ${orderAccuracy === opt ? "border-brand bg-brand-50/50 text-ink font-medium" : "border-gray-100 hover:bg-gray-50 text-gray-700"}`}>
                                  <input
                                    type="radio"
                                    name="accuracy"
                                    checked={orderAccuracy === opt}
                                    onChange={() => setOrderAccuracy(opt)}
                                    className="h-4 w-4 accent-[#FC8019]"
                                  />
                                  <span>{opt}</span>
                                </label>
                              ))}
                            </div>
                          </div>

                          {/* Recommend Radio */}
                          <div className="card p-6 space-y-3">
                            <div className="text-base font-medium text-ink">
                              {5 + selectedOrder.items.length}. Would you recommend {selectedOrder.vendor_name} to other students? <span className="text-red-600">*</span>
                            </div>
                            <div className="flex flex-wrap gap-3">
                              {RECOMMEND_OPTIONS.map((opt) => (
                                <label key={opt} className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm cursor-pointer ${wouldRecommend === opt ? "border-brand bg-brand-50 text-ink font-medium" : "border-gray-200 hover:bg-gray-50 text-gray-700"}`}>
                                  <input
                                    type="radio"
                                    name="recommend"
                                    checked={wouldRecommend === opt}
                                    onChange={() => setWouldRecommend(opt)}
                                    className="h-4 w-4 accent-[#FC8019]"
                                  />
                                  <span>{opt}</span>
                                </label>
                              ))}
                            </div>
                          </div>

                          {/* Long Answer + Main category + Anonymous */}
                          <div className="card p-6 space-y-4">
                            <div>
                              <div className="text-base font-medium text-ink">
                                {6 + selectedOrder.items.length}. Anything else {selectedOrder.vendor_name} should keep doing or improve?
                              </div>
                              <textarea
                                className="mt-2 w-full border-b border-gray-200 bg-transparent py-2 text-sm outline-none focus:border-brand min-h-[72px]"
                                placeholder="Your answer"
                                value={comment}
                                onChange={(e) => setComment(e.target.value)}
                              />
                            </div>
                            <div className="grid gap-4 pt-2 border-t border-gray-100 sm:grid-cols-2">
                              <div>
                                <label className="label text-xs">Primary feedback category</label>
                                <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
                                  {["general", "taste", "freshness", "hygiene", "quantity", "price"].map((c) => (
                                    <option key={c} value={c}>{c}</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="label text-xs">Attach meal photo (optional)</label>
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  className="block w-full text-xs text-gray-600 file:mr-2 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-brand"
                                  onChange={async (e) => {
                                    const f = e.target.files?.[0];
                                    if (!f) return;
                                    setUploadingPhoto(true);
                                    try {
                                      const res = await apiUpload<{ image_url: string }>("/feedback/image", "file", f);
                                      setImageUrl(res.image_url);
                                    } catch (ex: any) {
                                      setErr(ex.message || "Photo upload failed");
                                    } finally {
                                      setUploadingPhoto(false);
                                    }
                                  }}
                                />
                                {uploadingPhoto && <span className="text-[11px] text-gray-400">Uploading...</span>}
                                {imageUrl && <img src={assetUrl(imageUrl)} alt="Uploaded meal" className="mt-2 h-16 w-20 rounded-lg object-cover border border-gray-200" />}
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-4 pt-1">
                              <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                                <input type="checkbox" checked={isAnonymous} onChange={(e) => setIsAnonymous(e.target.checked)} className="h-4 w-4 accent-[#FC8019]" />
                                Submit anonymously (hide my name)
                              </label>
                              <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                                <input type="checkbox" checked={isPrivateFollowup} onChange={(e) => setIsPrivateFollowup(e.target.checked)} className="h-4 w-4 accent-[#FC8019]" />
                                Request private admin follow-up
                              </label>
                            </div>
                          </div>

                          {/* Google Form Submit Bar */}
                          <div className="flex items-center justify-between gap-4 pt-1 pb-6">
                            <button type="submit" disabled={submitting} className="btn-primary px-7 py-2.5">
                              {submitting ? "Submitting..." : "Submit"}
                            </button>
                            <button
                              type="button"
                              onClick={() => resetOrderForm(selectedOrder)}
                              className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:underline"
                            >
                              <RotateCcw size={14} /> Clear form
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  ) : (
                    <div className="card border-t-8 border-t-brand p-8 text-center space-y-3">
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand">
                        <ClipboardList size={22} />
                      </div>
                      <h2 className="text-lg font-semibold text-ink">No unreviewed completed orders</h2>
                      <p className="text-sm text-gray-600 max-w-md mx-auto">
                        As soon as an order is <strong>ready</strong> or <strong>completed</strong>, a personalized feedback form for those exact items will appear here.
                      </p>
                      <div className="flex flex-wrap justify-center gap-2 pt-2">
                        <Link href="/orders" className="btn-secondary">View my orders</Link>
                        <button type="button" onClick={() => setTab("general")} className="btn-primary">Open general feedback form</button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {tab === "responses" && (
            <div className="space-y-4">
              {mine.map((f) => (
                <div key={f.id} className="card p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-ink">
                        {f.vendor_name || "Campus feedback"}{" "}
                        <span className="text-xs font-normal text-gray-400 capitalize">({f.category})</span>
                      </div>
                      {f.order_number && (
                        <Link href={`/orders/${f.order_id}`} className="font-mono text-xs text-brand hover:underline">
                          Order {f.order_number}
                        </Link>
                      )}
                    </div>
                    <span className={`badge ${statusColor(f.status)}`}>{f.status}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
                    <StarRating value={f.rating_overall} readonly size={15} />
                    <span className="font-semibold text-ink">{f.rating_overall}/5</span>
                    {f.is_anonymous && <span className="rounded bg-gray-100 px-2 py-0.5 text-[11px]">anonymous</span>}
                    <span className="text-gray-400 ml-auto">{new Date(f.created_at).toLocaleString()}</span>
                  </div>

                  {(f.pickup_experience || f.order_accuracy || f.would_recommend) && (
                    <div className="flex flex-wrap gap-2 text-xs">
                      {f.pickup_experience && <span className="rounded-lg bg-gray-50 border border-gray-100 px-2.5 py-1">Pickup: <strong>{f.pickup_experience}</strong></span>}
                      {f.order_accuracy && <span className="rounded-lg bg-gray-50 border border-gray-100 px-2.5 py-1">Accuracy: <strong>{f.order_accuracy}</strong></span>}
                      {f.would_recommend && <span className="rounded-lg bg-gray-50 border border-gray-100 px-2.5 py-1">Recommend: <strong>{f.would_recommend}</strong></span>}
                    </div>
                  )}

                  {f.items?.length > 0 && (
                    <div className="rounded-xl bg-gray-50 p-3 space-y-2">
                      {f.items.map((it: any) => (
                        <div key={it.id} className="text-xs border-b border-gray-100 pb-2 last:border-0 last:pb-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-ink">{it.quantity}× {it.item_name}</span>
                            <div className="flex items-center gap-2">
                              {it.would_reorder && <span className="text-gray-500">Reorder: {it.would_reorder}</span>}
                              <StarRating value={it.rating} readonly size={12} />
                            </div>
                          </div>
                          {it.tags?.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {it.tags.map((t: string) => (
                                <span key={t} className="rounded-full bg-white border border-gray-200 px-2 py-0.5 text-[10px] text-gray-600">{t}</span>
                              ))}
                            </div>
                          )}
                          {it.comment && <div className="mt-1 text-gray-600 italic">&ldquo;{it.comment}&rdquo;</div>}
                        </div>
                      ))}
                    </div>
                  )}

                  {f.comment && <div className="text-sm text-gray-700">{f.comment}</div>}
                  {f.vendor_response && (
                    <div className="rounded-lg bg-brand-50 p-3 text-xs text-gray-700">
                      <span className="font-semibold text-brand">Vendor response:</span> {f.vendor_response}
                    </div>
                  )}
                  {f.admin_note && (
                    <div className="rounded-lg bg-blue-50 p-3 text-xs text-blue-800">
                      <span className="font-semibold">Admin note:</span> {f.admin_note}
                    </div>
                  )}
                </div>
              ))}
              {mine.length === 0 && <div className="card p-6 text-sm text-gray-500">No responses submitted yet.</div>}
            </div>
          )}

          {tab === "general" && (
            <form onSubmit={submitGeneral} className="space-y-4">
              <div className="card overflow-hidden border-t-8 border-t-brand p-6">
                <h2 className="text-xl font-semibold text-ink">General Campus Feedback Form</h2>
                <p className="mt-1 text-sm text-gray-600">For general canteen suggestions or feedback not tied to a specific order.</p>
              </div>
              <div className="card p-6 space-y-4">
                <div>
                  <label className="label">Vendor (optional)</label>
                  <select className="input" value={genForm.vendor_id} onChange={(e) => setGenForm({ ...genForm, vendor_id: e.target.value })}>
                    <option value="">General / campus</option>
                    {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="label">Category</label>
                    <select className="input" value={genForm.category} onChange={(e) => setGenForm({ ...genForm, category: e.target.value })}>
                      {["general", "taste", "freshness", "hygiene", "quantity", "price"].map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="label">Overall rating</label>
                    <div className="pt-2">
                      <StarRating value={genForm.rating_overall} onChange={(r) => setGenForm({ ...genForm, rating_overall: r })} size={22} />
                    </div>
                  </div>
                </div>
                <div>
                  <label className="label">Your response</label>
                  <textarea className="w-full border-b border-gray-200 bg-transparent py-2 text-sm outline-none focus:border-brand min-h-[84px]" value={genForm.comment} onChange={(e) => setGenForm({ ...genForm, comment: e.target.value })} placeholder="Share your feedback..." />
                </div>
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input type="checkbox" checked={genForm.is_anonymous} onChange={(e) => setGenForm({ ...genForm, is_anonymous: e.target.checked })} className="h-4 w-4 accent-[#FC8019]" />
                  Submit anonymously (identity hidden from vendor/public)
                </label>
              </div>
              <button className="btn-primary px-7 py-2.5" type="submit" disabled={submitting}>{submitting ? "Submitting..." : "Submit"}</button>
            </form>
          )}
        </div>
      </AppShell>
    </RequireAuth>
  );
}
