"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { apiFetch, formatPaise } from "@/lib/api";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";

export default function VendorAnalyticsPage() {
  const [data,setData]=useState<any>(null); const [err,setErr]=useState("");
  useEffect(()=>{apiFetch<any>("/vendor/analytics").then(setData).catch(e=>setErr(e.message));},[]);
  return (
    <RequireAuth roles={["vendor"]}>
      <AppShell title="Sales Analytics">
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        {data && (
          <div className="space-y-6">
            <div className="card p-5">
              <h2 className="font-semibold text-ink mb-4">Orders (last 7 days)</h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.daily}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="date" tick={{fontSize:12}} /><YAxis /><Tooltip /><Bar dataKey="orders" fill="#FC8019" radius={[6,6,0,0]} /></BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="card p-5"><h2 className="font-semibold text-ink mb-4">Revenue by day</h2><div className="space-y-2">{data.daily.map((d:any)=>(<div key={d.date} className="flex justify-between text-sm border-b border-gray-50 py-2"><span>{d.date}</span><span>{formatPaise(d.revenue_paise)}</span></div>))}</div></div>
              <div className="card p-5"><h2 className="font-semibold text-ink mb-4">Top items</h2><div className="space-y-2">{data.top_items.map((i:any)=>(<div key={i.name} className="flex justify-between text-sm border-b border-gray-50 py-2"><span>{i.name}</span><span>{i.quantity} sold</span></div>))}{data.top_items.length===0 && <div className="text-sm text-gray-500">No data yet.</div>}</div></div>
            </div>
          </div>
        )}
      </AppShell>
    </RequireAuth>
  );
}
