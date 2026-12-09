import { Link } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { Chip } from "../components/ui";

const SWAPS = [
  { a: ["Photography", "🎞️"], b: ["Painting", "🎨"], tone: "bg-forest-50", who: ["Meera", "Kabir"] },
  { a: ["Tattoo art", "🖋️"], b: ["Web development", "💻"], tone: "bg-coral-50", who: ["Kabir", "Rohan"] },
  { a: ["Skateboarding", "🛹"], b: ["Guitar", "🎸"], tone: "bg-lavender-50", who: ["Dev", "Sara"] },
  { a: ["Illustration", "✏️"], b: ["Dance", "💃"], tone: "bg-cream-200", who: ["Anika", "Tara"] },
];
const STEPS = [
  ["Share what you know", "Tell the circle what you can teach: from kickflips to coding to sourdough.", "🌱"],
  ["Find what you want to learn", "Search by skill, person or keyword. No perfect match needed.", "🔎"],
  ["Connect with someone nearby", "Meet neighbours on the map, or swap online. You decide the terms.", "📍"],
  ["Learn, teach, and grow together", "Agree on a swap, trade lessons, and keep the circle going.", "🤝"],
];

export default function Landing() {
  const { session } = useAuth();
  return (
    <>
      <section className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-lavender-100 blur-2xl" />
        <div aria-hidden className="pointer-events-none absolute -left-24 top-40 h-80 w-80 rounded-full bg-coral-100 blur-2xl" />
        <div className="relative mx-auto grid w-full items-center gap-12 px-[5vw] pb-16 pt-8 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:pt-16">
          <div>
            <Chip tone="coral" className="mb-5">Community first · no payments needed</Chip>
            <h1 className="text-5xl font-bold leading-[1.05] sm:text-6xl lg:text-7xl">Your skills are <span className="italic text-coral-600">worth sharing.</span></h1>
            <p className="mt-6 max-w-xl text-lg text-ink-500">
              SkillCircle is a place to swap what you know for what you want to learn. A photographer teaches portraits; a painter teaches colour. Nobody pays anybody: you trade time, curiosity and care.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              {session ? <Link to={session.onboarding_completed ? "/discover" : "/onboarding"} className="btn-primary px-7 py-3 text-base">Go to my circle</Link> : (<>
                <Link to="/signup" className="btn-primary px-7 py-3 text-base">Join the Community</Link>
                <Link to="/login" className="btn-outline px-7 py-3 text-base">Log In</Link></>)}
            </div>
            <p className="mt-5 text-sm font-bold text-forest-600">Everyone has something to teach and something to learn.</p>
          </div>

          <div className="relative" aria-label="Examples of skill exchanges">
            <p className="mb-3 text-xs font-bold uppercase tracking-wide text-ink-400">Example swaps (illustrations, not real members)</p>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              {SWAPS.map((s, i) => (
                <li key={i} className={`${s.tone} rounded-3xl border border-cream-300/70 p-4 shadow-card transition hover:-translate-y-1 hover:shadow-lift ${i % 2 ? "sm:translate-y-4 lg:translate-y-0 xl:translate-y-4" : ""}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-center"><div className="text-3xl" aria-hidden>{s.a[1]}</div><div className="mt-1 text-sm font-bold">{s.a[0]}</div></div>
                    <svg viewBox="0 0 40 24" className="h-6 w-10 text-coral-500" aria-label="swapped for" role="img"><path d="M4 8h28m0 0l-6-5m6 5l-6 5M36 16H8m0 0l6-5m-6 5l6 5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    <div className="text-center"><div className="text-3xl" aria-hidden>{s.b[1]}</div><div className="mt-1 text-sm font-bold">{s.b[0]}</div></div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section aria-labelledby="how" className="mx-auto w-full px-[5vw] py-14">
        <h2 id="how" className="text-3xl font-bold sm:text-4xl">How it works</h2>
        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(([t, d, e], i) => (
            <li key={t} className="card relative p-6 transition hover:-translate-y-1 hover:shadow-lift">
              <span className="absolute right-5 top-4 font-display text-5xl font-bold text-cream-300" aria-hidden>{i + 1}</span>
              <span className="text-3xl" aria-hidden>{e}</span>
              <h3 className="mt-3 text-xl font-bold">{i + 1}. {t}</h3>
              <p className="mt-2 text-sm text-ink-500">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="community" className="mx-auto w-full px-[5vw]">
        <div className="grid gap-8 rounded-4xl bg-forest-600 p-8 text-cream-50 sm:p-12 lg:grid-cols-2 lg:items-center">
          <div>
            <h2 id="community" className="!text-cream-50 text-3xl font-bold sm:text-4xl">Built on community, not commerce.</h2>
            <p className="mt-4 text-forest-100">SkillCircle began with a simple belief: emerging artists and curious people do better together. There is no paywall between you and the people you want to learn from. Messaging and discovery are free.</p>
          </div>
          <ul className="grid gap-3 text-sm sm:grid-cols-2">
            {[["Safe by design", "Block, report and privacy controls on every profile."], ["You choose the terms", "In person or online, what you trade and when."], ["Local first", "Approximate distance only. Never your address."], ["Real people", "Optional, consent-based verification."]].map(([t, d]) => (
              <li key={t} className="rounded-2xl bg-forest-700/60 p-4"><p className="font-bold">{t}</p><p className="mt-1 text-forest-100">{d}</p></li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6 xl:max-w-4xl">
        <h2 className="text-3xl font-bold sm:text-4xl">What could you teach this week?</h2>
        <p className="mt-3 text-ink-500">It takes a few minutes to set up your profile and show us one skill on video.</p>
        {!session && <Link to="/signup" className="btn-coral mt-6 px-8 py-3 text-base">Join the Community</Link>}
      </section>
    </>
  );
}