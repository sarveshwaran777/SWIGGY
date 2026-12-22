"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { apiFetch, formatPaise } from "@/lib/api";
import Link from "next/link";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";

export default function AdminOverview() {
  const [data,setData]=useState<any>(null); const [err,setErr]=useState("");
  useEffect(()=>{apiFetch<any>("/admin/analytics").then(setData).catch(e=>setErr(e.message));},[]);
  const m=data?.metrics;
  return (
    <RequireAuth roles={["admin"]}>
      <AppShell title="Admin Dashboard">
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[ ["Students",m?.total_students],["Vendors (approved)",`${m?.approved_vendors ?? "-"} / ${m?.total_vendors ?? "-"}`],["Orders",m?.total_orders],["Revenue",m?formatPaise(m.revenue_paise):"-"],["Avg rating",m?.avg_rating ?? "-"],["Feedback resolution", m?`${m.feedback_resolution_rate}%`:"-"],["Active polls",m?.active_polls],["Total votes",m?.total_votes] ].map(([label,val])=>(
            <div key={String(label)} className="card p-5"><div className="text-sm text-gray-500">{label}</div><div className="mt-2 text-2xl font-semibold text-ink">{val ?? "-"}</div></div>
          ))}
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <div className="card p-5">
            <h2 className="font-semibold text-ink mb-4">Orders & revenue (7 days)</h2>
            <div className="h-72">
              {data && <ResponsiveContainer width="100%" height="100%"><BarChart data={data.daily}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="date" tick={{fontSize:12}} /><YAxis /><Tooltip /><Bar dataKey="orders" fill="#FC8019" radius={[6,6,0,0]} /></BarChart></ResponsiveContainer>}
            </div>
          </div>
          <div className="card p-5">
            <h2 className="font-semibold text-ink mb-4">Quick actions</h2>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <Link href="/admin/vendors" className="rounded-lg border border-gray-100 p-4 hover:bg-brand-50">Manage vendors</Link>
              <Link href="/admin/polls" className="rounded-lg border border-gray-100 p-4 hover:bg-brand-50">Manage polls</Link>
              <Link href="/admin/feedback" className="rounded-lg border border-gray-100 p-4 hover:bg-brand-50">Moderate feedback</Link>
              <Link href="/admin/orders" className="rounded-lg border border-gray-100 p-4 hover:bg-brand-50">Monitor orders</Link>
              <Link href="/admin/students" className="rounded-lg border border-gray-100 p-4 hover:bg-brand-50">Students</Link>
              <Link href="/admin/audit" className="rounded-lg border border-gray-100 p-4 hover:bg-brand-50">Audit logs</Link>
            </div>
            <div className="mt-5">
              <h3 className="font-medium text-gray-800 mb-2">Popular items</h3>
              <div className="space-y-2">{(data?.popular_items||[]).map((i:any)=>(<div key={i.name} className="flex justify-between text-sm"><span>{i.name}</span><span className="text-gray-500">{i.quantity}</span></div>))}</div>
            </div>
          </div>
        </div>
      </AppShell>
    </RequireAuth>
  );
}
