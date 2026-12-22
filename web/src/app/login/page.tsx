"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { apiFetch } from "@/lib/api";
import { BellRing, ChefHat, Clock3, GraduationCap, KeyRound, Monitor, Shield, ShieldCheck, Store, UtensilsCrossed } from "lucide-react";

type Campus = { id: string; name: string; college_id: string };
type College = { id: string; name: string; code: string; campuses: Campus[] };
type PortalRole = "student" | "vendor" | "admin";

const ROLE_CARDS: { key: PortalRole; label: string; icon: any; hint: string }[] = [
  { key: "student", label: "Student", icon: GraduationCap, hint: "Order food, track QR tokens, vote & review" },
  { key: "vendor", label: "Vendor", icon: Store, hint: "Receive live orders, scan QR & manage menu" },
  { key: "admin", label: "Admin", icon: Shield, hint: "Approve vendors, polls, feedback & analytics" },
];

export default function LoginPage() {
  const { login, loginWithOtp } = useAuth();
  const router = useRouter();
  const [roleTab, setRoleTab] = useState<PortalRole>("student");
  const [colleges, setColleges] = useState<College[]>([]);
  const [collegeId, setCollegeId] = useState("");
  const [campusId, setCampusId] = useState("");
  const [authMode, setAuthMode] = useState<"password" | "otp">("password");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(true);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiFetch<College[]>("/colleges").then(setColleges).catch(() => {});
    if (typeof window !== "undefined") {
      const r = new URLSearchParams(window.location.search).get("role");
      if (r === "student" || r === "vendor" || r === "admin") {
        setRoleTab(r);
        if (r !== "student") setAuthMode("password");
      }
    }
  }, []);

  const selectedCollege = colleges.find((c) => c.id === collegeId);
  const campuses = selectedCollege?.campuses || [];

  const routeAfterLogin = (role: string) => {
    router.push(role === "admin" ? "/admin" : role === "vendor" ? "/vendor" : "/dashboard");
  };

  const handleRequestOtp = async () => {
    setError(""); setInfo("");
    if (!identifier.trim()) { setError("Enter your registered college email or Student ID first."); return; }
    setLoading(true);
    try {
      const r = await apiFetch<{ ok: boolean; message: string }>("/auth/otp/request", {
        method: "POST",
        body: JSON.stringify({ identifier: identifier.trim(), campus_id: campusId || null }),
      });
      setOtpSent(true);
      setInfo(r.message);
    } catch (err: any) {
      setError(err.message || "Could not send OTP");
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(""); setInfo("");
    if (!termsAccepted) { setError("Please accept the CampusPass Terms & Privacy Policy to continue."); return; }
    setLoading(true);
    try {
      const user =
        authMode === "password"
          ? await login(identifier.trim(), password, campusId || null)
          : await loginWithOtp(identifier.trim(), otp.trim(), campusId || null);
      routeAfterLogin(user.role);
    } catch (err: any) {
      setError(err.message || "Login failed");
    } finally {
      setLoading(false);
    }
  };

  const activeRoleMeta = ROLE_CARDS.find((r) => r.key === roleTab)!;

  return (
    <div className="min-h-screen bg-gradient-to-br from-brand-50 via-white to-brand-100/60 px-4 py-10">
      <div className="mx-auto grid max-w-5xl items-center gap-8 lg:grid-cols-2">
        <div className="hidden lg:block">
          <Link href="/" className="mb-8 inline-flex items-center gap-2">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand text-xl font-bold text-white shadow-orange">C</div>
            <div>
              <div className="text-xl font-bold text-ink">CampusPass</div>
              <div className="text-xs text-gray-500">Your Campus Food. Your Choice.</div>
            </div>
          </Link>
          <div className="rounded-3xl bg-gradient-to-br from-brand via-[#FF8B2C] to-[#FFA24D] p-8 text-white shadow-orange">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/20 px-3 py-1 text-xs font-medium">
              <UtensilsCrossed size={14} /> Campus-Only: Student · Vendor · Admin
            </div>
            <h2 className="mt-5 text-4xl font-bold leading-tight">One campus food hub for Students, Vendors &amp; Admins.</h2>
            <p className="mt-4 text-white/90">Order ahead, receive orders in real time, verify pickup via QR scanner, and manage campus dining end-to-end.</p>
            <div className="mt-7 space-y-3 text-sm">
              <div className="flex items-center gap-3 rounded-xl bg-white/15 p-3"><GraduationCap size={18} /> <span><strong>Students:</strong> Browse menus, SmartQueue, GroupBite &amp; FoodVoice.</span></div>
              <div className="flex items-center gap-3 rounded-xl bg-white/15 p-3"><Store size={18} /> <span><strong>Vendors:</strong> Live order alerts, QR pickup scanner &amp; all-food catalog.</span></div>
              <div className="flex items-center gap-3 rounded-xl bg-white/15 p-3"><Shield size={18} /> <span><strong>Admins:</strong> Approve outlets, manage MenuVote &amp; view analytics.</span></div>
              <div className="flex items-center gap-3 rounded-xl bg-white/15 p-3"><Monitor size={18} /> <span>Works on college-approved web browsers &amp; canteen kiosks.</span></div>
            </div>
          </div>
        </div>

        <div className="mx-auto w-full max-w-md">
          <Link href="/" className="mb-6 flex items-center gap-2 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-white font-bold shadow-orange">C</div>
            <div>
              <div className="text-lg font-semibold leading-tight">CampusPass</div>
              <div className="text-[11px] text-gray-500">Your Campus Food. Your Choice.</div>
            </div>
          </Link>
          <div className="card p-6 sm:p-7">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h1 className="text-2xl font-semibold text-ink">Sign in</h1>
                <p className="mt-0.5 text-sm text-gray-600">{activeRoleMeta.hint}</p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-medium text-brand-700 shrink-0">
                <ShieldCheck size={13} /> Web &amp; Kiosk
              </span>
            </div>

            {/* Strictly 3 Portals: Student, Vendor, Admin */}
            <div className="mt-5 grid grid-cols-3 gap-1.5 rounded-xl bg-gray-100 p-1 text-xs">
              {ROLE_CARDS.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => { setRoleTab(r.key); if (r.key !== "student") setAuthMode("password"); }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 font-medium transition-colors ${roleTab === r.key ? "bg-white text-brand-700 shadow-sm" : "text-gray-600 hover:text-ink"}`}
                >
                  <r.icon size={14} /> {r.label}
                </button>
              ))}
            </div>

            {roleTab === "student" && (
              <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => { setAuthMode("password"); setError(""); }}
                  className={`rounded-lg py-1.5 font-medium transition-colors ${authMode === "password" ? "bg-white text-ink shadow-sm" : "text-gray-600"}`}
                >
                  Password
                </button>
                <button
                  type="button"
                  onClick={() => { setAuthMode("otp"); setError(""); }}
                  className={`rounded-lg py-1.5 font-medium transition-colors ${authMode === "otp" ? "bg-white text-ink shadow-sm" : "text-gray-600"}`}
                >
                  OTP Sign-in
                </button>
              </div>
            )}

            {error && <div className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
            {info && <div className="mt-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{info}</div>}

            <form onSubmit={onSubmit} className="mt-5 space-y-4">
              {colleges.length > 0 && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="label text-xs">College (optional)</label>
                    <select className="input py-2 text-xs" value={collegeId} onChange={(e) => { setCollegeId(e.target.value); setCampusId(""); }}>
                      <option value="">All / Auto-detect</option>
                      {colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="label text-xs">Campus</label>
                    <select className="input py-2 text-xs" value={campusId} onChange={(e) => setCampusId(e.target.value)} disabled={!collegeId}>
                      <option value="">Any campus</option>
                      {campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label className="label">{roleTab === "student" ? "College email or Student ID" : `${activeRoleMeta.label} email`}</label>
                <input
                  className="input"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  required
                  placeholder={roleTab === "student" ? "you@college.edu or Student ID" : `${roleTab}@college.edu`}
                />
              </div>

              {authMode === "password" || roleTab !== "student" ? (
                <div>
                  <label className="label">Password</label>
                  <input
                    className="input"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    placeholder="Enter your password"
                  />
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="label mb-0">6-digit One-Time Code</label>
                    <button type="button" onClick={handleRequestOtp} disabled={loading} className="text-xs font-medium text-brand hover:underline inline-flex items-center gap-1">
                      <KeyRound size={12} /> {otpSent ? "Resend OTP" : "Send OTP"}
                    </button>
                  </div>
                  <input
                    className="input font-mono tracking-widest"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    required
                    placeholder="Enter 6-digit OTP"
                    maxLength={8}
                  />
                </div>
              )}

              <label className="flex items-start gap-2 text-xs text-gray-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="mt-0.5 accent-[#FC8019]"
                />
                <span>I agree to the CampusPass Terms of Use &amp; Campus Privacy Policy.</span>
              </label>

              <button className="btn-primary w-full" disabled={loading}>
                {loading ? "Signing in..." : authMode === "otp" && roleTab === "student" ? "Verify & sign in" : `Sign in as ${activeRoleMeta.label}`}
              </button>
            </form>

            <p className="mt-4 text-sm text-gray-600">
              No account? <Link href={`/register?role=${roleTab}`} className="text-brand font-medium hover:underline">Create {activeRoleMeta.label.toLowerCase()} account</Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
