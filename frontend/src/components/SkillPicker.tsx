import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import type { Skill } from "../lib/types";
import { Chip, Input } from "./ui";

/** Type to search the catalogue, or add your own skill with Enter. */
export default function SkillPicker({ value, onChange, max = 12, label, tone = "green" }: { value: string[]; onChange: (v: string[]) => void; max?: number; label: string; tone?: "green" | "coral" }) {
  const [q, setQ] = useState(""); const [hits, setHits] = useState<Skill[]>([]); const [popular, setPopular] = useState<Skill[]>([]);
  const t = useRef<number>();
  useEffect(() => { api<Skill[]>("/skills").then((s) => setPopular(s.slice(0, 40))).catch(() => undefined); }, []);
  useEffect(() => {
    window.clearTimeout(t.current);
    if (q.trim().length < 1) return setHits([]);
    t.current = window.setTimeout(() => api<Skill[]>("/skills/search", { query: { q: q.trim() } }).then(setHits).catch(() => setHits([])), 200);
    return () => window.clearTimeout(t.current);
  }, [q]);
  const has = (n: string) => value.some((v) => v.toLowerCase() === n.toLowerCase());
  const add = (n: string) => { const name = n.trim().replace(/\s+/g, " "); if (!name || name.length > 60 || has(name) || value.length >= max) return; onChange([...value, name]); setQ(""); setHits([]); };
  const suggestions = (q ? hits : popular.filter((s) => !has(s.name)).slice(0, 12)).filter((s) => !has(s.name));
  return (
    <div className="space-y-3">
      <div className="relative">
        <Input aria-label={label} value={q} placeholder="Search skills, or type your own and press Enter" disabled={value.length >= max}
          onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(q); } }} />
      </div>
      {suggestions.length > 0 && (
        <div className="flex flex-wrap gap-2" aria-label="Suggestions">
          {suggestions.map((s) => <button key={s.id} type="button" onClick={() => add(s.name)} className="chip bg-cream-200 text-ink-500 transition hover:bg-forest-100 hover:text-forest-700">+ {s.name}</button>)}
          {q.trim() && !hits.some((h) => h.name.toLowerCase() === q.trim().toLowerCase()) && <button type="button" onClick={() => add(q)} className="chip bg-lavender-100 text-lavender-700">+ Add “{q.trim()}”</button>}
        </div>
      )}
      <ul className="flex flex-wrap gap-2" aria-label="Selected skills">
        {value.map((n) => (
          <li key={n}><Chip tone={tone} className="!text-sm !px-3 !py-1.5">{n}<button type="button" onClick={() => onChange(value.filter((v) => v !== n))} aria-label={`Remove ${n}`} className="ml-1 rounded-full px-1 hover:bg-white/60">×</button></Chip></li>
        ))}
        {value.length === 0 && <li className="text-sm text-ink-400">Nothing added yet.</li>}
      </ul>
      <p className="text-xs text-ink-400">{value.length}/{max} added</p>
    </div>
  );
}
