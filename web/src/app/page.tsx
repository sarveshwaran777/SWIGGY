"use client";
import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { FoodImage } from "@/components/FoodImage";
import {
  ArrowRight, BarChart3, BellRing, ChefHat, ClipboardList, Clock3, GraduationCap, MessageSquare,
  PackageCheck, QrCode, Shield, Store, Users, UtensilsCrossed, Vote, Wallet,
} from "lucide-react";

const steps = [
  { icon: UtensilsCrossed, title: "1. Student orders", desc: "Browse campus vendors, add dishes to the cart, pick a pick-up slot and place the order." },
  { icon: BellRing, title: "2. Vendor receives instantly", desc: "The vendor dashboard alerts with a sound and toast the moment a new order arrives." },
  { icon: ChefHat, title: "3. Vendor accepts & prepares", desc: "One tap accepts the order and moves it into Preparing, then Ready for pickup." },
  { icon: QrCode, title: "4. Pick up with token", desc: "The student tracks the live status and collects the food by showing the pickup token." },
];

const features = [
  { icon: Store, title: "FoodDiscovery", desc: "Approved campus vendors with real menu photos, prices, cuisine and live stock." },
  { icon: Clock3, title: "SmartQueue", desc: "Order ahead, choose a pickup slot and skip the canteen queue with a pickup token." },
  { icon: MessageSquare, title: "FoodVoice", desc: "Structured feedback with an anonymous option and vendor responses." },
  { icon: Vote, title: "MenuVote", desc: "Students vote on upcoming specials; admins turn winners into menus." },
  { icon: Wallet, title: "BudgetBite", desc: "Find affordable meals that fit your daily budget." },
  { icon: Users, title: "GroupBite", desc: "Order together with friends in a shared cart and check out as one." },
  { icon: ClipboardList, title: "MenuFlex", desc: "A weekly view of what every campus kitchen is serving." },
  { icon: BarChart3, title: "Admin Analytics", desc: "Orders, revenue, feedback resolution, polls and audit logs per campus." },
];

export default function Home() {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading && user) {
      if (user.role === "admin") router.replace("/admin");
      else if (user.role === "vendor") router.replace("/vendor");
      else router.replace("/dashboard");
    }
  }, [user, loading, router]);

  return (
    <div className="min-h-screen bg-white">
      <header className="sticky top-0 z-30 border-b border-gray-100 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3">
          <Link href="/" className="flex min-w-0 items-center gap-2">
            <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl bg-brand text-base sm:text-lg font-bold text-white shadow-orange">C</div>
            <div className="min-w-0">
              <div className="text-base font-bold leading-tight text-ink truncate">CampusPass</div>
              <div className="hidden text-[11px] text-gray-500 sm:block">Your Campus Food. Your Choice.</div>
            </div>
          </Link>
          <nav className="hidden items-center gap-6 text-sm text-gray-600 md:flex">
            <a href="#portals" className="hover:text-brand">Portals</a>
            <a href="#how" className="hover:text-brand">How it works</a>
            <a href="#features" className="hover:text-brand">Features</a>
            <a href="#vendors" className="hover:text-brand">For vendors</a>
          </nav>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link href="/login" className="btn-ghost px-3 py-2 text-xs sm:px-4 sm:py-2.5 sm:text-sm whitespace-nowrap">Log in</Link>
            <Link href="/register" className="btn-primary px-3 py-2 text-xs sm:px-4 sm:py-2.5 sm:text-sm whitespace-nowrap">Get started</Link>
          </div>
        </div>
      </header>

      {/* Orange hero — Swiggy-inspired */}
      <section className="relative overflow-hidden bg-gradient-to-br from-brand via-[#FF8B2C] to-[#FFA24D]">
        <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-32 right-1/4 h-80 w-80 rounded-full bg-white/10" />
        <div className="relative mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:py-14 lg:grid-cols-2 lg:items-center lg:gap-10 lg:py-20">
          <div className="text-white">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/20 px-3 py-1 text-xs sm:text-sm font-medium">
              <UtensilsCrossed size={15} /> Smart campus food ecosystem
            </div>
            <h1 className="mt-4 sm:mt-5 text-3xl font-bold leading-tight sm:text-5xl">
              Campus food, <br className="hidden sm:block" /> without the queue.
            </h1>
            <p className="mt-4 sm:mt-5 max-w-xl text-base sm:text-lg text-white/90">
              Order from your college canteens, track every step as the vendor accepts and prepares your food, and pick it up with your token — all in one place.
            </p>
            <div className="mt-6 sm:mt-8 flex flex-col sm:flex-row sm:flex-wrap gap-3">
              <Link href="/register" className="btn bg-white px-5 py-3 font-semibold text-brand-700 shadow-lg hover:bg-brand-50 w-full sm:w-auto">
                Order now <ArrowRight size={16} />
              </Link>
              <Link href="/register" className="btn border border-white/60 bg-white/10 px-5 py-3 font-semibold text-white hover:bg-white/20 w-full sm:w-auto">
                <Store size={16} /> Partner as a vendor
              </Link>
            </div>
            <div className="mt-6 sm:mt-8 flex flex-wrap gap-x-5 gap-y-2 text-xs sm:text-sm text-white/90">
              <span className="flex items-center gap-1.5"><CheckDot /> Live order alerts for vendors</span>
              <span className="flex items-center gap-1.5"><CheckDot /> 50% cancellation policy</span>
              <span className="flex items-center gap-1.5"><CheckDot /> Campus-scoped &amp; role-based</span>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-md lg:max-w-lg pb-0 lg:pb-8">
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              {[
                { img: "idli.jpg", name: "Idli Sambar", meta: "Campus Canteen · ₹40" },
                { img: "chicken_biryani.jpg", name: "Chicken Biryani", meta: "Biryani House · ₹150" },
                { img: "cold_coffee.jpg", name: "Cold Coffee", meta: "Snack Shack · ₹50" },
                { img: "samosa.jpg", name: "Samosa", meta: "Snack Shack · ₹30" },
              ].map((d, i) => (
                <div key={d.img} className={`overflow-hidden rounded-2xl border-2 sm:border-4 border-white/70 bg-white shadow-xl ${i % 2 === 1 ? "sm:translate-y-4 lg:translate-y-6" : ""}`}>
                  <div className="h-28 w-full overflow-hidden sm:h-36">
                    <FoodImage src={`/uploads/seed/${d.img}`} alt={d.name} className="h-full w-full object-cover" />
                  </div>
                  <div className="p-2.5">
                    <div className="text-xs sm:text-sm font-semibold text-ink truncate">{d.name}</div>
                    <div className="text-[11px] text-gray-500 truncate">{d.meta}</div>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 lg:mt-0 lg:absolute lg:-bottom-4 lg:left-1/2 lg:w-[88%] lg:-translate-x-1/2 rounded-2xl border border-brand-100 bg-white p-3.5 shadow-orange">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-green-100 text-green-700"><PackageCheck size={18} /></div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-ink truncate">Order ready for pickup!</div>
                    <div className="text-[11px] text-gray-500 truncate">Chai Point · Token 4F2A9C</div>
                  </div>
                </div>
                <span className="badge shrink-0 bg-green-50 text-green-700">Ready</span>
              </div>
            </div>
          </div>
        </div>
        <div className="hidden h-6 lg:block" />
      </section>

      {/* 3 Portals: Student, Vendor, Admin */}
      <section id="portals" className="mx-auto max-w-7xl px-4 pt-12 pb-6 sm:pt-20">
        <div className="text-center">
          <div className="text-sm font-semibold uppercase tracking-wide text-brand">Three Campus Roles</div>
          <h2 className="mt-2 text-3xl font-bold text-ink">Built strictly for Students, Vendors &amp; College Admins</h2>
          <p className="mx-auto mt-2 max-w-2xl text-gray-600">No external delivery clutter — choose your campus portal to continue.</p>
        </div>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {[
            { icon: GraduationCap, title: "Student Portal", role: "student", desc: "Browse today's campus menu, order ahead with SmartQueue, collaborate in GroupBite, vote in MenuVote & submit FoodVoice reviews." },
            { icon: Store, title: "Vendor Portal", role: "vendor", desc: "Receive instant order alerts with sound, manage all food categories & allergens, verify pickup via QR scanner & track revenue." },
            { icon: Shield, title: "Admin Portal", role: "admin", desc: "Approve campus vendors, publish MenuVote polls, moderate feedback, and monitor campus-wide orders & audit logs." },
          ].map((p) => (
            <div key={p.role} className="card p-6 flex flex-col justify-between">
              <div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand"><p.icon size={22} /></div>
                <h3 className="mt-4 text-lg font-semibold text-ink">{p.title}</h3>
                <p className="mt-2 text-sm text-gray-600">{p.desc}</p>
              </div>
              <div className="mt-5 flex gap-2">
                <Link href={`/login?role=${p.role}`} className="btn-primary flex-1 text-center">Sign in</Link>
                <Link href={`/register?role=${p.role}`} className="btn-secondary">Register</Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="mx-auto max-w-7xl px-4 pt-14 pb-10">
        <div className="text-center">
          <div className="text-sm font-semibold uppercase tracking-wide text-brand">How CampusPass works</div>
          <h2 className="mt-2 text-3xl font-bold text-ink">From “I’m hungry” to “Order ready” in four steps</h2>
          <p className="mx-auto mt-3 max-w-2xl text-gray-600">Every order travels through a clear lifecycle so students know exactly what’s happening and vendors never miss an order.</p>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s) => (
            <div key={s.title} className="card p-5">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand text-white shadow-orange"><s.icon size={20} /></div>
              <div className="mt-4 font-semibold text-ink">{s.title}</div>
              <p className="mt-1.5 text-sm text-gray-600">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Features */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-12">
        <div className="text-center">
          <div className="text-sm font-semibold uppercase tracking-wide text-brand">Everything in one platform</div>
          <h2 className="mt-2 text-3xl font-bold text-ink">Built for students, vendors and colleges</h2>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <div key={f.title} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-soft transition-transform hover:-translate-y-0.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand"><f.icon size={20} /></div>
              <div className="mt-3 font-semibold text-ink">{f.title}</div>
              <p className="mt-1 text-sm text-gray-600">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* For vendors */}
      <section id="vendors" className="mx-auto max-w-7xl px-4 py-10">
        <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-brand via-[#FF8B2C] to-[#FFA24D] px-6 py-10 text-white sm:px-10">
          <div className="grid gap-8 lg:grid-cols-2 lg:items-center">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-white/20 px-3 py-1 text-xs font-medium"><BellRing size={14} /> For campus vendors</div>
              <h2 className="mt-4 text-3xl font-bold leading-tight">Never miss an order. Get a sound + alert the second a student orders.</h2>
              <p className="mt-3 text-white/90">Manage your menu with real food photos, accept orders, update preparation status, verify pickup tokens and track daily revenue from one dashboard.</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/register" className="btn bg-white px-5 py-3 font-semibold text-brand-700 hover:bg-brand-50">Register your outlet <ArrowRight size={16} /></Link>
                <Link href="/login" className="btn border border-white/60 bg-white/10 px-5 py-3 font-semibold text-white hover:bg-white/20">Vendor login</Link>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { icon: BellRing, title: "Live order alerts", desc: "Toast + sound + badge for every new order." },
                { icon: ChefHat, title: "One-tap preparing", desc: "Accept & start preparing in a single click." },
                { icon: PackageCheck, title: "Token verification", desc: "Complete handovers securely with the pickup token." },
                { icon: Shield, title: "Audit-logged", desc: "Every order action is recorded for transparency." },
              ].map((x) => (
                <div key={x.title} className="rounded-2xl bg-white/15 p-4">
                  <x.icon size={20} />
                  <div className="mt-2 font-semibold">{x.title}</div>
                  <div className="mt-1 text-sm text-white/85">{x.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-gray-100 py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 text-sm text-gray-500 sm:flex-row">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand text-xs font-bold text-white">C</div>
            <span className="font-semibold text-ink">CampusPass</span>
            <span>© {new Date().getFullYear()}</span>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/login" className="hover:text-brand">Log in</Link>
            <Link href="/register" className="hover:text-brand">Create account</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

function CheckDot() {
  return <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-white/25 text-[10px] font-bold">✓</span>;
}
