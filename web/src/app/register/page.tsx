"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { apiFetch } from "@/lib/api";

type Campus = { id: string; name: string; college_id: string };
type College = { id: string; name: string; code: string; campuses: Campus[] };

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const [colleges, setColleges] = useState<College[]>([]);
  const [termsAccepted, setTermsAccepted] = useState(true);
  const [form, setForm] = useState({
    full_name: "", email: "", password: "", role: "student",
    college_id: "", campus_id: "", phone: "", institute_name: "",
    vendor_name: "", student_id_code: "", department: "", year_of_study: "",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiFetch<College[]>("/colleges").then(setColleges).catch(() => {});
    if (typeof window !== "undefined") {
      const r = new URLSearchParams(window.location.search).get("role");
      if (r === "student" || r === "vendor" || r === "admin") {
        setForm((p) => ({ ...p, role: r }));
      }
    }
  }, []);
  const selectedCollege = colleges.find((c) => c.id === form.college_id);
  const campuses = selectedCollege?.campuses || [];

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!termsAccepted) { setError("Please accept the Terms & Privacy Policy."); return; }
    if (form.role === "student" && !form.phone.trim()) { setError("Phone number is required for student accounts."); return; }
    if (form.role === "student" && !form.institute_name.trim()) { setError("Institute name is required for student accounts."); return; }
    setLoading(true);
    try {
      const payload: any = {
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
        campus_id: form.campus_id || null,
        phone: form.phone.trim() || null,
        institute_name: form.institute_name.trim() || selectedCollege?.name || null,
      };
      if (form.role === "student") {
        payload.student_id_code = form.student_id_code.trim() || null;
        payload.department = form.department.trim() || null;
        payload.year_of_study = form.year_of_study.trim() || null;
      }
      if (form.role === "vendor") payload.vendor_name = form.vendor_name;
      const user = await register(payload);
      router.push(user.role === "admin" ? "/admin" : user.role === "vendor" ? "/vendor" : "/dashboard");
    } catch (err: any) {
      setError(err.message || "Registration failed");
    } finally {
      setLoading(false);
    }
  };

  const set = (k: string, v: string) => setForm((p) => ({ ...p, [k]: v }));

  return (
    <div className="min-h-screen bg-gradient-to-br from-brand-50 via-white to-brand-100/60 px-4 py-10">
      <div className="mx-auto max-w-lg">
        <Link href="/" className="mb-8 flex items-center gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-white font-bold shadow-orange">C</div>
          <div>
            <div className="text-lg font-semibold leading-tight">CampusPass</div>
            <div className="text-[11px] text-gray-500">Your Campus Food. Your Choice.</div>
          </div>
        </Link>
        <div className="card p-6">
          <h1 className="text-2xl font-semibold text-ink">Create your account</h1>
          <p className="mt-1 text-sm text-gray-600">Join your campus food ecosystem.</p>
          {error && <div className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <div>
              <label className="label">Full name</label>
              <input className="input" value={form.full_name} onChange={(e) => set("full_name", e.target.value)} required minLength={2} placeholder="e.g. Aisha Sharma" />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="label">College email</label>
                <input className="input" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} required placeholder="you@college.edu" />
              </div>
              <div>
                <label className="label">Phone number {form.role === "student" && <span className="text-red-600">*</span>}</label>
                <input className="input" type="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} required={form.role === "student"} placeholder="10-digit mobile" pattern="[0-9+\-\s]{10,15}" title="Enter a valid phone number" />
              </div>
            </div>
            <div>
              <label className="label">Password</label>
              <input className="input" type="password" value={form.password} onChange={(e) => set("password", e.target.value)} required minLength={6} placeholder="Minimum 6 characters" />
            </div>
            <div>
              <label className="label">Role</label>
              <select className="input" value={form.role} onChange={(e) => set("role", e.target.value)}>
                <option value="student">Student</option>
                <option value="vendor">Vendor</option>
                <option value="admin">College Admin</option>
              </select>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="label">College</label>
                <select className="input" value={form.college_id} onChange={(e) => { const cid = e.target.value; const col = colleges.find((c) => c.id === cid); setForm((p) => ({ ...p, college_id: cid, campus_id: "", institute_name: col?.name || p.institute_name })); }} required>
                  <option value="">Select college</option>
                  {colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Campus</label>
                <select className="input" value={form.campus_id} onChange={(e) => set("campus_id", e.target.value)} required>
                  <option value="">Select campus</option>
                  {campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="label">Institute name {form.role === "student" && <span className="text-red-600">*</span>}</label>
              <input className="input" value={form.institute_name} onChange={(e) => set("institute_name", e.target.value)} required={form.role === "student"} placeholder="Your college / institute name" />
            </div>
            {form.role === "student" && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="label">Student ID</label>
                  <input className="input" value={form.student_id_code} onChange={(e) => set("student_id_code", e.target.value)} placeholder="e.g. 22CS001" />
                </div>
                <div>
                  <label className="label">Department</label>
                  <input className="input" value={form.department} onChange={(e) => set("department", e.target.value)} placeholder="e.g. CSE" />
                </div>
                <div>
                  <label className="label">Year</label>
                  <input className="input" value={form.year_of_study} onChange={(e) => set("year_of_study", e.target.value)} placeholder="e.g. 3rd Year" />
                </div>
              </div>
            )}
            {form.role === "vendor" && (
              <div>
                <label className="label">Vendor / outlet name</label>
                <input className="input" value={form.vendor_name} onChange={(e) => set("vendor_name", e.target.value)} required />
              </div>
            )}
            <label className="flex items-start gap-2 text-xs text-gray-600 cursor-pointer">
              <input type="checkbox" checked={termsAccepted} onChange={(e) => setTermsAccepted(e.target.checked)} className="mt-0.5 accent-[#FC8019]" />
              <span>I consent to CampusPass Terms of Use and Campus Privacy Policy.</span>
            </label>
            <button className="btn-primary w-full" disabled={loading}>{loading ? "Creating account..." : "Create account"}</button>
          </form>
          <p className="mt-4 text-sm text-gray-600">Already have an account? <Link href="/login" className="text-brand font-medium hover:underline">Sign in</Link></p>
          {colleges.length === 0 && <p className="mt-4 text-xs text-amber-700 bg-amber-50 rounded-lg p-3">No colleges found yet. Contact your campus administrator to configure colleges and campuses.</p>}
        </div>
      </div>
    </div>
  );
}
