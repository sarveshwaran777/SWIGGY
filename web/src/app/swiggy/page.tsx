"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { RequireAuth } from "@/components/RequireAuth";
import { AppShell } from "@/components/AppShell";

export default function CampusOnlyRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/vendors");
  }, [router]);

  return (
    <RequireAuth>
      <AppShell title="CampusPass">
        <div className="card p-6 text-sm text-gray-600">
          CampusPass operates exclusively for campus Students, Vendors, and College Admins. Redirecting to campus canteens...
        </div>
      </AppShell>
    </RequireAuth>
  );
}
