"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { apiFetch } from "@/lib/api";

export default function VendorSlotsPage() {
  const [slots, setSlots] = useState<any[]>([]);
  const [form, setForm] = useState({ slot_date: new Date().toISOString().slice(0,10), start_time:"12:00", end_time:"12:30", capacity:20 });
  const [err,setErr]=useState(""); const [msg,setMsg]=useState("");
  const load = ()=>apiFetch<any[]>("/vendor/pickup-slots").then(setSlots).catch(e=>setErr(e.message));
  useEffect(()=>{load();},[]);
  const create = async (e:React.FormEvent)=>{ e.preventDefault(); setErr(""); setMsg(""); try{ await apiFetch(`/vendor/pickup-slots?slot_date=${form.slot_date}&start_time=${form.start_time}&end_time=${form.end_time}&capacity=${form.capacity}`,{method:"POST"}); setMsg("Slot created."); load(); } catch(e:any){ setErr(e.message);} };
  return (
    <RequireAuth roles={["vendor"]}>
      <AppShell title="Pickup Slots">
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        {msg && <div className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">{msg}</div>}
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="card p-5">
            <h2 className="font-semibold mb-4">Create slot</h2>
            <form onSubmit={create} className="space-y-3">
              <div><label className="label">Date</label><input className="input" type="date" value={form.slot_date} onChange={e=>setForm({...form,slot_date:e.target.value})} /></div>
              <div className="grid grid-cols-2 gap-3"><div><label className="label">Start</label><input className="input" type="time" value={form.start_time} onChange={e=>setForm({...form,start_time:e.target.value})} /></div><div><label className="label">End</label><input className="input" type="time" value={form.end_time} onChange={e=>setForm({...form,end_time:e.target.value})} /></div></div>
              <div><label className="label">Capacity</label><input className="input" type="number" min={1} value={form.capacity} onChange={e=>setForm({...form,capacity:Number(e.target.value)})} /></div>
              <button className="btn-primary w-full" type="submit">Create slot</button>
            </form>
          </div>
          <div className="lg:col-span-2 card p-5">
            <h2 className="font-semibold mb-4">Upcoming slots</h2>
            <div className="space-y-2">
              {slots.map(s=>(<div key={s.id} className="flex items-center justify-between rounded-lg border border-gray-100 p-3 text-sm"><div><div className="font-medium">{s.slot_date} • {s.start_time}-{s.end_time}</div><div className="text-gray-500">Booked {s.booked_count}/{s.capacity}</div></div><span className={`badge ${s.is_active?"bg-green-50 text-green-700":"bg-gray-100 text-gray-600"}`}>{s.is_active?"Active":"Inactive"}</span></div>))}
              {slots.length===0 && <div className="text-sm text-gray-500">No slots yet.</div>}
            </div>
          </div>
        </div>
      </AppShell>
    </RequireAuth>
  );
}
