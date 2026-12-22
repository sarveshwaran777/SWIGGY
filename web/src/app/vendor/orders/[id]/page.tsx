"use client";
import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { RequireAuth } from "@/components/RequireAuth";
import { AppShell } from "@/components/AppShell";

export default function VendorOrderRedirectPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();

  useEffect(() => {
    if (params?.id) {
      router.replace(`/vendor/orders?order=${encodeURIComponent(params.id)}`);
    } else {
      router.replace("/vendor/orders");
    }
  }, [params?.id, router]);

  return (
    <RequireAuth roles={["vendor"]}>
      <AppShell title="Order Management">
        <div className="card p-6 text-sm text-gray-500">Opening order in Order Management...</div>
      </AppShell>
    </RequireAuth>
  );
}
