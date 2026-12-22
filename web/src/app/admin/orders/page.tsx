"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { apiFetch, formatPaise, statusColor } from "@/lib/api";

export default function AdminOrdersPage() {
  const [rows, setRows] = useState<any[]>([]); const [err, setErr] = useState("");
  useEffect(() => { apiFetch<any[]>("/admin/orders").then(setRows).catch(e => setErr(e.message)); }, []);
  return (
    <RequireAuth roles={["admin"]}>
      <AppShell title="Order Monitoring">
        {err && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        <div className="card overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-600"><tr><th className="p-3">Order #</th><th className="p-3">Token</th><th className="p-3">Vendor</th><th className="p-3">Student</th><th className="p-3">Total</th><th className="p-3">Cancellation fee</th><th className="p-3">Payment</th><th className="p-3">Status</th><th className="p-3">Created</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id} className="border-t border-gray-100">
                  <td className="p-3 font-mono text-xs font-medium">{r.order_number || "-"}</td>
                  <td className="p-3 font-mono">{r.pickup_token}</td>
                  <td className="p-3">{r.vendor_name || "-"}</td>
                  <td className="p-3">{r.student_name || "-"}</td>
                  <td className="p-3">{formatPaise(r.total_paise)}</td>
                  <td className="p-3">{r.cancellation_fee_paise > 0 ? <span className="text-red-600 font-medium">{formatPaise(r.cancellation_fee_paise)}{r.cancelled_by ? ` (${r.cancelled_by})` : ""}</span> : "-"}</td>
                  <td className="p-3"><span className={`badge ${statusColor(r.payment_status || "pending")}`}>{(r.payment_status || "pending").replace(/_/g, " ")}</span></td>
                  <td className="p-3"><span className={`badge ${statusColor(r.status)}`}>{r.status}</span></td>
                  <td className="p-3 text-gray-500 whitespace-nowrap">{new Date(r.created_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <div className="p-6 text-sm text-gray-500">No orders yet.</div>}
        </div>
      </AppShell>
    </RequireAuth>
  );
}
