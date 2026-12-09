import { Link } from "react-router-dom";
import type { PublicProfile } from "../lib/types";
import { Avatar, Chip } from "./ui";

export const FORMAT_LABEL: Record<string, string> = { in_person: "In person", online: "Online", both: "In person or online" };
export const AVAIL_LABEL: Record<string, string> = { weekday_mornings: "Weekday mornings", weekday_afternoons: "Weekday afternoons", weekday_evenings: "Weekday evenings", weekends: "Weekends", flexible: "Flexible" };

export function VerifiedBadge({ v }: { v: PublicProfile["verification"] }) {
  if (v.status !== "verified") return null;
  return <Chip tone="green" title={v.is_simulated ? "Demo-mode verification: simulated, not a real identity check" : "Verified"}>✓ {v.is_simulated ? "Verified (demo)" : "Verified"}</Chip>;
}

export default function ProfileCard({ p, onFocus }: { p: PublicProfile; onFocus?: () => void }) {
  const video = p.videos[0];
  return (
    <article className="card group relative flex flex-col overflow-hidden transition duration-200 hover:-translate-y-1 hover:shadow-lift" onMouseEnter={onFocus}>
      <div className="relative aspect-video bg-forest-50">
        {video ? <img src={video.poster_url} alt={`Preview of ${p.display_name}'s skill video`} loading="lazy" className="h-full w-full object-cover" onError={(e) => ((e.target as HTMLImageElement).style.visibility = "hidden")} /> : <div className="grid h-full place-items-center text-sm text-ink-400">No video preview</div>}
        {video && <span className="absolute inset-0 grid place-items-center" aria-hidden><span className="grid h-12 w-12 place-items-center rounded-full bg-white/90 text-forest-700 shadow transition group-hover:scale-110">▶</span></span>}
        {p.match.label && <Chip tone={p.match.reciprocal ? "coral" : "lavender"} className="absolute left-3 top-3 !bg-white/95" title={p.match.reasons.join(" · ")}>{p.match.reciprocal ? "⇄ " : ""}{p.match.label}</Chip>}
        {p.is_demo && <Chip tone="neutral" className="absolute right-3 top-3 !bg-white/95" title="A fictional account created for demo purposes">Demo account</Chip>}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-center gap-3">
          <Avatar src={p.photo_preview_url} name={p.display_name} size={52} />
          <div className="min-w-0">
            <h3 className="truncate text-xl font-bold"><Link to={`/profiles/${p.id}`} className="after:absolute after:inset-0 hover:underline focus-visible:outline-none">{p.display_name}</Link></h3>
            <p className="truncate text-sm text-ink-500">{[p.distance_label, FORMAT_LABEL[p.exchange_format]].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        {p.bio && <p className="line-clamp-2 text-sm text-ink-500">{p.bio}</p>}
        <div className="space-y-2 text-sm">
          <div className="flex flex-wrap items-center gap-1.5"><span className="mr-1 text-xs font-bold uppercase tracking-wide text-ink-400">Teaches</span>{p.offers.slice(0, 3).map((o) => <Chip key={o.skill.id} tone="green">{o.skill.name}</Chip>)}{p.offers.length > 3 && <span className="text-xs text-ink-400">+{p.offers.length - 3}</span>}</div>
          <div className="flex flex-wrap items-center gap-1.5"><span className="mr-1 text-xs font-bold uppercase tracking-wide text-ink-400">Wants</span>{p.wants.slice(0, 3).map((o) => <Chip key={o.skill.id} tone="coral">{o.skill.name}</Chip>)}{p.wants.length > 3 && <span className="text-xs text-ink-400">+{p.wants.length - 3}</span>}</div>
        </div>
        <div className="mt-auto flex items-center justify-between pt-1 text-xs text-ink-400">
          <span>{p.availability.map((a) => AVAIL_LABEL[a] || a).slice(0, 2).join(", ") || "Availability not set"}</span>
          <VerifiedBadge v={p.verification} />
        </div>
      </div>
      <div className="border-t border-cream-300/70 px-5 py-3 text-sm font-bold text-forest-600">View full profile →</div>
    </article>
  );
}
