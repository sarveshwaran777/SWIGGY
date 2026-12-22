"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { FoodImage } from "@/components/FoodImage";
import { RequireAuth } from "@/components/RequireAuth";
import { apiFetch, apiUpload, assetUrl, formatPaise } from "@/lib/api";
import { Copy, ImagePlus, Loader2, Minus, Plus, Search, Store, Trash2 } from "lucide-react";

const FOOD_CATEGORIES = [
  { key: "breakfast", label: "Breakfast" },
  { key: "lunch", label: "Lunch" },
  { key: "snacks", label: "Snacks" },
  { key: "dinner", label: "Dinner" },
  { key: "beverage", label: "Beverages" },
  { key: "south_indian", label: "South Indian" },
  { key: "north_indian", label: "North Indian" },
  { key: "biryani", label: "Biryani & Rice" },
  { key: "chinese", label: "Chinese & Noodles" },
  { key: "fast_food", label: "Fast Food & Rolls" },
  { key: "healthy", label: "Healthy & Salads" },
  { key: "desserts", label: "Desserts & Sweets" },
  { key: "bakery", label: "Bakery & Cakes" },
  { key: "juices", label: "Juices & Shakes" },
  { key: "combos", label: "Combos & Thalis" },
];

const ALLERGEN_PRESETS = ["Dairy", "Nuts", "Gluten", "Egg", "Soy"];

const emptyForm = {
  name: "",
  description: "",
  category: "snacks",
  custom_category: "",
  price_rupees: "",
  is_veg: true,
  is_available: true,
  stock_qty: 50,
  allergens: "",
  image_url: "",
};

function catLabel(key: string) {
  const found = FOOD_CATEGORIES.find((c) => c.key === key);
  return found ? found.label : key.replace(/_/g, " ");
}

export default function VendorMenuPage() {
  const [items, setItems] = useState<any[]>([]);
  const [profile, setProfile] = useState<any>(null);
  const [gallery, setGallery] = useState<{ name: string; image_url: string }[]>([]);
  const [showGallery, setShowGallery] = useState(false);
  const [editingOutlet, setEditingOutlet] = useState(false);
  const [outletForm, setOutletForm] = useState({ name: "", cuisine_type: "", opening_time: "", closing_time: "", description: "", is_active: true });

  const [form, setForm] = useState<any>(emptyForm);
  const [editing, setEditing] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string>("");
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [dietFilter, setDietFilter] = useState<"all" | "veg" | "non_veg" | "out">("all");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  const fileRef = useRef<HTMLInputElement>(null);
  const editFileRef = useRef<HTMLInputElement>(null);
  const outletFileRef = useRef<HTMLInputElement>(null);
  const editTargetRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [menuRows, prof, gal] = await Promise.all([
        apiFetch<any[]>("/vendor/menu-items"),
        apiFetch<any>("/vendor/profile").catch(() => null),
        apiFetch<any[]>("/vendor/food-gallery").catch(() => []),
      ]);
      setItems(menuRows);
      setGallery(gal);
      if (prof) {
        setProfile(prof);
        setOutletForm({
          name: prof.name || "",
          cuisine_type: prof.cuisine_type || "",
          opening_time: prof.opening_time || "",
          closing_time: prof.closing_time || "",
          description: prof.description || "",
          is_active: prof.is_active ?? true,
        });
      }
    } catch (e: any) {
      setErr(e.message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const pickFile = (f: File | null) => {
    if (f && f.size > 3 * 1024 * 1024) { setErr("Image must be 3 MB or smaller."); return; }
    setFile(f);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(f ? URL.createObjectURL(f) : "");
    if (f) setForm((p: any) => ({ ...p, image_url: "" }));
  };

  const toggleAllergen = (a: string) => {
    const cur = (form.allergens || "").split(",").map((s: string) => s.trim()).filter(Boolean);
    const exists = cur.some((x: string) => x.toLowerCase() === a.toLowerCase());
    const next = exists ? cur.filter((x: string) => x.toLowerCase() !== a.toLowerCase()) : [...cur, a];
    setForm((p: any) => ({ ...p, allergens: next.join(", ") }));
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setMsg("");
    const effectiveCat = form.category === "__custom__" ? form.custom_category.trim().toLowerCase().replace(/\s+/g, "_") : form.category;
    if (!effectiveCat) { setErr("Please enter a category name."); return; }
    if (!editing && !file && !form.image_url) {
      setErr("Please upload a food photo or choose one from the gallery.");
      return;
    }
    setSaving(true);
    const payload: any = {
      name: form.name.trim(),
      description: form.description.trim() || null,
      category: effectiveCat,
      price_paise: Math.round(Number(form.price_rupees) * 100),
      is_veg: !!form.is_veg,
      is_available: !!form.is_available,
      stock_qty: Number(form.stock_qty),
      allergens: form.allergens.trim() || null,
    };
    if (!file && form.image_url) payload.image_url = form.image_url;

    try {
      let saved: any;
      if (editing) saved = await apiFetch<any>(`/vendor/menu-items/${editing}`, { method: "PATCH", body: JSON.stringify(payload) });
      else saved = await apiFetch<any>("/vendor/menu-items", { method: "POST", body: JSON.stringify(payload) });
      if (file && saved?.id) {
        await apiUpload(`/vendor/menu-items/${saved.id}/image`, "file", file);
      }
      setMsg(editing ? "Menu item updated." : "Menu item added.");
      setForm(emptyForm);
      setEditing(null);
      setShowGallery(false);
      pickFile(null);
      if (fileRef.current) fileRef.current.value = "";
      await load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (it: any) => {
    const known = FOOD_CATEGORIES.some((c) => c.key === it.category);
    setEditing(it.id);
    setForm({
      name: it.name,
      description: it.description || "",
      category: known ? it.category : "__custom__",
      custom_category: known ? "" : it.category,
      price_rupees: (it.price_paise / 100).toString(),
      is_veg: it.is_veg,
      is_available: it.is_available,
      stock_qty: it.stock_qty,
      allergens: it.allergens || "",
      image_url: it.image_url || "",
    });
    pickFile(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const duplicateItem = (it: any) => {
    const known = FOOD_CATEGORIES.some((c) => c.key === it.category);
    setEditing(null);
    setForm({
      name: `${it.name} (Copy)`,
      description: it.description || "",
      category: known ? it.category : "__custom__",
      custom_category: known ? "" : it.category,
      price_rupees: (it.price_paise / 100).toString(),
      is_veg: it.is_veg,
      is_available: true,
      stock_qty: it.stock_qty || 50,
      allergens: it.allergens || "",
      image_url: it.image_url || "",
    });
    pickFile(null);
    setMsg(`Loaded copy of "${it.name}" — customize name/price and click Add item.`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const cancelEdit = () => {
    setEditing(null);
    setForm(emptyForm);
    pickFile(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  const patchItem = async (id: string, body: any) => {
    setErr("");
    try {
      await apiFetch(`/vendor/menu-items/${id}`, { method: "PATCH", body: JSON.stringify(body) });
      load();
    } catch (e: any) { setErr(e.message); }
  };

  const deleteItem = async (it: any) => {
    if (!confirm(`Delete "${it.name}"? (If it was ordered before, it will be hidden and marked sold out.)`)) return;
    setErr(""); setMsg("");
    try {
      const res = await apiFetch<any>(`/vendor/menu-items/${it.id}`, { method: "DELETE" });
      setMsg(res.message || "Item removed.");
      if (editing === it.id) cancelEdit();
      load();
    } catch (e: any) { setErr(e.message); }
  };

  const replaceImage = async (itemId: string, f: File | null) => {
    if (!f) return;
    setErr(""); setMsg("");
    if (f.size > 3 * 1024 * 1024) { setErr("Image must be 3 MB or smaller."); return; }
    setUploadingId(itemId);
    try {
      await apiUpload(`/vendor/menu-items/${itemId}/image`, "file", f);
      setMsg("Photo updated.");
      load();
    } catch (e: any) { setErr(e.message); }
    finally { setUploadingId(null); }
  };

  const saveOutlet = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setMsg("");
    try {
      await apiFetch("/vendor/profile", { method: "PATCH", body: JSON.stringify(outletForm) });
      setMsg("Outlet details updated.");
      setEditingOutlet(false);
      load();
    } catch (e: any) { setErr(e.message); }
  };

  const toggleOutletActive = async () => {
    if (!profile) return;
    try {
      await apiFetch("/vendor/profile", { method: "PATCH", body: JSON.stringify({ is_active: !profile.is_active }) });
      setMsg(profile.is_active ? "Outlet paused — hidden from ordering." : "Outlet is now open and accepting orders.");
      load();
    } catch (e: any) { setErr(e.message); }
  };

  const usedCategories = useMemo(() => Array.from(new Set(items.map((i) => i.category))).sort(), [items]);

  const visibleItems = useMemo(() => {
    let list = items;
    if (catFilter !== "all") list = list.filter((i) => i.category === catFilter);
    if (dietFilter === "veg") list = list.filter((i) => i.is_veg);
    else if (dietFilter === "non_veg") list = list.filter((i) => !i.is_veg);
    else if (dietFilter === "out") list = list.filter((i) => !i.is_available || i.stock_qty <= 0);
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((i) =>
        i.name.toLowerCase().includes(q) ||
        (i.description || "").toLowerCase().includes(q) ||
        (i.category || "").toLowerCase().includes(q) ||
        (i.allergens || "").toLowerCase().includes(q)
      );
    }
    return list;
  }, [items, catFilter, dietFilter, search]);

  const stats = useMemo(() => ({
    total: items.length,
    available: items.filter((i) => i.is_available && i.stock_qty > 0).length,
    out: items.filter((i) => !i.is_available || i.stock_qty <= 0).length,
    veg: items.filter((i) => i.is_veg).length,
  }), [items]);

  return (
    <RequireAuth roles={["vendor"]}>
      <AppShell
        title="Food & Menu Management"
        subtitle="Manage all food categories, allergens, prices, stock, photos, and outlet hours"
        action={
          profile && (
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={toggleOutletActive} className={`btn ${profile.is_active ? "bg-green-50 text-green-700 border border-green-200 hover:bg-green-100" : "bg-amber-50 text-amber-800 border border-amber-200"}`}>
                {profile.is_active ? "Outlet Open" : "Outlet Paused"}
              </button>
              <button onClick={() => setEditingOutlet(!editingOutlet)} className="btn-secondary">
                <Store size={15} /> {editingOutlet ? "Close Outlet Settings" : "Edit Outlet & Cuisines"}
              </button>
            </div>
          )
        }
      >
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        {msg && <div className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">{msg}</div>}

        {editingOutlet && profile && (
          <form onSubmit={saveOutlet} className="mb-6 card p-5 space-y-4 border-brand-200">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold text-ink">Outlet Details &amp; Cuisines Served</h2>
              <div className="flex items-center gap-2">
                <input
                  ref={outletFileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try { await apiUpload("/vendor/profile/image", "file", f); setMsg("Cover photo updated."); load(); }
                    catch (ex: any) { setErr(ex.message); }
                    e.target.value = "";
                  }}
                />
                <button type="button" onClick={() => outletFileRef.current?.click()} className="btn-secondary py-1.5 text-xs">
                  Change cover photo
                </button>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div><label className="label">Outlet name</label><input className="input" value={outletForm.name} onChange={(e) => setOutletForm({ ...outletForm, name: e.target.value })} required /></div>
              <div><label className="label">Cuisines served</label><input className="input" value={outletForm.cuisine_type} onChange={(e) => setOutletForm({ ...outletForm, cuisine_type: e.target.value })} placeholder="e.g. South Indian, Chinese, Snacks" /></div>
              <div><label className="label">Opening time</label><input className="input" type="time" value={outletForm.opening_time} onChange={(e) => setOutletForm({ ...outletForm, opening_time: e.target.value })} /></div>
              <div><label className="label">Closing time</label><input className="input" type="time" value={outletForm.closing_time} onChange={(e) => setOutletForm({ ...outletForm, closing_time: e.target.value })} /></div>
            </div>
            <div><label className="label">Description</label><input className="input" value={outletForm.description} onChange={(e) => setOutletForm({ ...outletForm, description: e.target.value })} /></div>
            <div className="flex gap-2">
              <button type="submit" className="btn-primary">Save outlet details</button>
              <button type="button" onClick={() => setEditingOutlet(false)} className="btn-ghost">Cancel</button>
            </div>
          </form>
        )}

        {/* Quick Menu Metrics */}
        <div className="grid gap-3 grid-cols-2 lg:grid-cols-4 mb-6">
          <div className="card p-4"><div className="text-xs text-gray-500">Total dishes</div><div className="mt-1 text-2xl font-semibold text-ink">{stats.total}</div></div>
          <div className="card p-4"><div className="text-xs text-gray-500">Available now</div><div className="mt-1 text-2xl font-semibold text-green-700">{stats.available}</div></div>
          <div className="card p-4"><div className="text-xs text-gray-500">Sold out / Hidden</div><div className="mt-1 text-2xl font-semibold text-amber-600">{stats.out}</div></div>
          <div className="card p-4"><div className="text-xs text-gray-500">Veg / Non-veg</div><div className="mt-1 text-2xl font-semibold text-ink">{stats.veg} / {stats.total - stats.veg}</div></div>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Add / Edit Food Form */}
          <div className="card p-5 h-fit lg:col-span-4">
            <h2 className="font-semibold text-ink mb-4">{editing ? "Edit food item" : "Add any food item"}</h2>
            <form onSubmit={save} className="space-y-3">
              <div>
                <label className="label">Food photo {!editing && <span className="text-red-600">*</span>}</label>
                <div className="flex items-center gap-3">
                  <div className="h-20 w-24 shrink-0 overflow-hidden rounded-lg border border-dashed border-gray-300 bg-gray-50 flex items-center justify-center">
                    {preview ? (
                      <img src={preview} alt="Preview" className="h-full w-full object-cover" />
                    ) : form.image_url ? (
                      <img src={assetUrl(form.image_url)} alt="Selected" className="h-full w-full object-cover" />
                    ) : (
                      <ImagePlus size={22} className="text-gray-400" />
                    )}
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="block w-full text-xs text-gray-600 file:mr-2 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-brand hover:file:bg-brand-100"
                      onChange={(e) => pickFile(e.target.files?.[0] || null)}
                    />
                    {gallery.length > 0 && (
                      <button type="button" onClick={() => setShowGallery(!showGallery)} className="text-[11px] font-medium text-brand hover:underline">
                        {showGallery ? "Hide gallery" : "Or pick from built-in food gallery"}
                      </button>
                    )}
                  </div>
                </div>
                {showGallery && gallery.length > 0 && (
                  <div className="mt-2 grid grid-cols-4 gap-1.5 rounded-lg border border-gray-100 bg-gray-50 p-2 max-h-40 overflow-y-auto">
                    {gallery.map((g) => (
                      <button
                        key={g.image_url}
                        type="button"
                        onClick={() => { pickFile(null); setForm((p: any) => ({ ...p, image_url: g.image_url })); setShowGallery(false); }}
                        className={`overflow-hidden rounded border text-left ${form.image_url === g.image_url ? "border-brand ring-2 ring-brand/40" : "border-gray-200"}`}
                        title={g.name}
                      >
                        <img src={assetUrl(g.image_url)} alt={g.name} className="h-12 w-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div><label className="label">Dish name *</label><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required placeholder="e.g. Paneer Roll, Chicken Biryani, Mango Lassi" /></div>
              <div><label className="label">Description</label><input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Ingredients, serving size, spice level..." /></div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Food category</label>
                  <select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                    {FOOD_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                    <option value="__custom__">+ Custom category...</option>
                  </select>
                </div>
                <div>
                  <label className="label">Price (₹) *</label>
                  <input className="input" type="number" min="1" step="0.5" value={form.price_rupees} onChange={(e) => setForm({ ...form, price_rupees: e.target.value })} required />
                </div>
              </div>

              {form.category === "__custom__" && (
                <div>
                  <label className="label">Custom category name *</label>
                  <input className="input" value={form.custom_category} onChange={(e) => setForm({ ...form, custom_category: e.target.value })} placeholder="e.g. Momos, Ice Cream, Thali" required />
                </div>
              )}

              <div>
                <label className="label">Allergens / Dietary tags (optional)</label>
                <input className="input" value={form.allergens} onChange={(e) => setForm({ ...form, allergens: e.target.value })} placeholder="e.g. Dairy, Nuts, Gluten" />
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {ALLERGEN_PRESETS.map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => toggleAllergen(a)}
                      className={`rounded-full px-2 py-0.5 text-[11px] border ${(form.allergens || "").toLowerCase().includes(a.toLowerCase()) ? "bg-amber-50 border-amber-300 text-amber-800" : "bg-white border-gray-200 text-gray-600"}`}
                    >
                      + {a}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div><label className="label">Stock qty</label><input className="input" type="number" min="0" value={form.stock_qty} onChange={(e) => setForm({ ...form, stock_qty: e.target.value })} /></div>
                <div className="flex items-end gap-4 pb-2">
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.is_veg} onChange={(e) => setForm({ ...form, is_veg: e.target.checked })} className="accent-[#FC8019]" />Veg</label>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.is_available} onChange={(e) => setForm({ ...form, is_available: e.target.checked })} className="accent-[#FC8019]" />Available</label>
                </div>
              </div>

              <div className="flex gap-2 pt-1">
                <button className="btn-primary flex-1" type="submit" disabled={saving}>{saving ? "Saving..." : editing ? "Update item" : "Add food item"}</button>
                {editing && <button type="button" className="btn-secondary" onClick={cancelEdit}>Cancel</button>}
              </div>
            </form>
          </div>

          {/* Menu Catalog */}
          <div className="card p-5 lg:col-span-8 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="font-semibold text-ink">Menu items ({visibleItems.length})</h2>
              <div className="relative flex-1 sm:max-w-xs">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input className="input py-1.5 pl-8 text-sm" placeholder="Search dishes or allergens..." value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button onClick={() => setCatFilter("all")} className={`rounded-full px-3 py-1 text-xs font-medium ${catFilter === "all" ? "bg-brand text-white" : "bg-gray-100 text-gray-700"}`}>All categories</button>
              {usedCategories.map((c) => (
                <button key={c} onClick={() => setCatFilter(c)} className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${catFilter === c ? "bg-brand text-white" : "bg-gray-100 text-gray-700 hover:bg-brand-50"}`}>
                  {catLabel(c)}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5 border-b border-gray-100 pb-3">
              {(
                [
                  ["all", "All diet & stock"],
                  ["veg", "Veg only"],
                  ["non_veg", "Non-veg only"],
                  ["out", "Sold out / Hidden"],
                ] as const
              ).map(([k, label]) => (
                <button key={k} onClick={() => setDietFilter(k)} className={`rounded-lg px-2.5 py-1 text-xs ${dietFilter === k ? "bg-ink text-white" : "bg-white border border-gray-200 text-gray-600"}`}>{label}</button>
              ))}
            </div>

            <input
              ref={editFileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => { const f = e.target.files?.[0] || null; const id = editTargetRef.current; if (id) replaceImage(id, f); e.target.value = ""; }}
            />

            <div className="space-y-3">
              {visibleItems.map((it) => (
                <div key={it.id} className={`flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center ${!it.is_available || it.stock_qty <= 0 ? "border-gray-200 bg-gray-50/70" : "border-gray-100"}`}>
                  <div className="h-20 w-24 shrink-0 overflow-hidden rounded-lg bg-gray-100 relative">
                    {it.image_url ? <FoodImage src={it.image_url} alt={it.name} /> : <div className="flex h-full w-full items-center justify-center text-xs text-gray-400">No photo</div>}
                    {uploadingId === it.id && <div className="absolute inset-0 bg-white/70 flex items-center justify-center"><Loader2 size={18} className="animate-spin text-brand" /></div>}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-gray-900">{it.name}</span>
                      <span className="badge bg-gray-100 text-gray-700 capitalize">{catLabel(it.category)}</span>
                      <span className={`text-xs ${it.is_veg ? "text-green-600" : "text-red-600"}`}>{it.is_veg ? "● Veg" : "● Non-veg"}</span>
                    </div>
                    <div className="text-sm text-gray-700 font-medium">{formatPaise(it.price_paise)}</div>
                    {it.description && <div className="text-xs text-gray-500 line-clamp-1">{it.description}</div>}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
                      <span className={it.is_available && it.stock_qty > 0 ? "text-green-700" : "text-red-600"}>
                        {it.is_available && it.stock_qty > 0 ? `Visible · Stock ${it.stock_qty}` : !it.is_available ? "Hidden from students" : "Sold out (0 stock)"}
                      </span>
                      {it.allergens && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-800">Allergens: {it.allergens}</span>}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 sm:items-end shrink-0">
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => patchItem(it.id, { stock_qty: Math.max(0, it.stock_qty - 1) })} className="rounded border border-gray-200 p-1 hover:bg-gray-100" title="Decrease stock"><Minus size={12} /></button>
                      <span className="px-2 text-xs font-mono">{it.stock_qty}</span>
                      <button type="button" onClick={() => patchItem(it.id, { stock_qty: it.stock_qty + 5, is_available: true })} className="rounded border border-gray-200 p-1 hover:bg-gray-100" title="Add 5 stock"><Plus size={12} /></button>
                      <button type="button" onClick={() => patchItem(it.id, { stock_qty: 0 })} className="ml-1 rounded border border-gray-200 px-2 py-0.5 text-[11px] text-gray-600 hover:bg-gray-100">Sold out</button>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap sm:justify-end">
                      <button className="btn-secondary px-2.5 py-1 text-xs" onClick={() => { editTargetRef.current = it.id; editFileRef.current?.click(); }}>Photo</button>
                      <button className="btn-secondary px-2.5 py-1 text-xs" onClick={() => patchItem(it.id, { is_available: !it.is_available })}>{it.is_available ? "Hide" : "Show"}</button>
                      <button className="btn-ghost px-2 py-1 text-xs" onClick={() => duplicateItem(it)} title="Duplicate as new item"><Copy size={13} /></button>
                      <button className="btn-ghost px-2.5 py-1 text-xs" onClick={() => startEdit(it)}>Edit</button>
                      <button className="btn-ghost px-2 py-1 text-xs text-red-600" onClick={() => deleteItem(it)} title="Delete / archive"><Trash2 size={13} /></button>
                    </div>
                  </div>
                </div>
              ))}
              {visibleItems.length === 0 && <div className="text-sm text-gray-500 py-4 text-center">No menu items match this filter.</div>}
            </div>
          </div>
        </div>
      </AppShell>
    </RequireAuth>
  );
}
