"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { apiFetch } from "@/lib/api";

export default function AdminStudentsPage() {
  const [rows,setRows]=useState<any[]>([]); const [err,setErr]=useState("");
  useEffect(()=>{apiFetch<any[]>("/admin/students").then(setRows).catch(e=>setErr(e.message));},[]);
  return (
    <RequireAuth roles={["admin"]}>
      <AppShell title="Students">
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        <div className="card overflow-x-auto">
          <table className="min-w-full text-sm"><thead className="bg-gray-50 text-left text-gray-600"><tr><th className="p-3">Name</th><th className="p-3">Email</th><th className="p-3">Phone</th><th className="p-3">Active</th></tr></thead>
            <tbody>{rows.map(r=>(<tr key={r.id} className="border-t border-gray-100"><td className="p-3 font-medium">{r.full_name}</td><td className="p-3">{r.email}</td><td className="p-3">{r.phone||"-"}</td><td className="p-3">{r.is_active?"Yes":"No"}</td></tr>))}</tbody>
          </table>
          {rows.length===0 && <div className="p-6 text-sm text-gray-500">No students found.</div>}
        </div>
      </AppShell>
    </RequireAuth>
  );
}
