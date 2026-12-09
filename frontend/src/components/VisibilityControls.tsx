import { useState } from "react";
import { api, errorMessage } from "../lib/api";
import type { Preferences } from "../lib/types";
import { Alert, Toggle } from "./ui";

const ROWS: [keyof Preferences, string, string][] = [
  ["show_pronouns", "Show my pronouns", "On your public profile."],
  ["show_gender", "Show my gender", "Off by default. Only shown if you turn it on."],
  ["show_sexuality", "Show my sexuality", "Off by default. Never required."],
  ["show_age", "Show my age", "Your birth date is never shown."],
  ["share_approx_location", "Share my approximate distance", "Others see “about 3 km away”, never an address."],
  ["show_in_discovery", "Show me in discovery", "Turn off to pause: nobody will find you, but you can still use your conversations."],
];
export default function VisibilityControls({ prefs, onChange }: { prefs: Preferences; onChange: (p: Preferences) => void }) {
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const flip = async (k: keyof Preferences, v: boolean) => {
    setBusy(true); setErr(null); const prev = prefs; onChange({ ...prefs, [k]: v });
    try { onChange(await api<Preferences>("/preferences", { method: "PATCH", body: { [k]: v } })); } catch (e) { onChange(prev); setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  return <div className="divide-y divide-cream-300">{err && <Alert>{err}</Alert>}{ROWS.map(([k, l, h]) => <Toggle key={k} label={l} hint={h} checked={prefs[k]} disabled={busy} onChange={(v) => flip(k, v)} />)}</div>;
}
