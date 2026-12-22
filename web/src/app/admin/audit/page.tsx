"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { apiFetch } from "@/lib/api";

export default function AdminAuditPage() {
  const [rows,setRows]=useState<any[]>([]); const [err,setErr]=useState("");
  useEffect(()=>{apiFetch<any[]>("/admin/audit-logs").then(setRows).catch(e=>setErr(e.message));},[]);
  return (
    <RequireAuth roles={["admin"]}>
      <AppShell title="Audit Logs">
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        <div className="card overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-600"><tr><th className="p-3">Time</th><th className="p-3">Action</th><th className="p-3">Entity</th><th className="p-3">Details</th></tr></thead>
            <tbody>
              {rows.map(r=>(<tr key={r.id} className="border-t border-gray-100 align-top"><td className="p-3 text-gray-500 whitespace-nowrap">{new Date(r.created_at).toLocaleString()}</td><td className="p-3 font-medium">{r.action}</td><td className="p-3 text-gray-600">{r.entity_type}{r.entity_id?` (${r.entity_id.slice(0,8)}…)`:""}</td><td className="p-3 text-gray-600">{r.details||"-"}</td></tr>))}
            </tbody>
          </table>
          {rows.length===0 && <div className="p-6 text-sm text-gray-500">No audit logs yet.</div>}
        </div>
      </AppShell>
    </RequireAuth>
  );
}
