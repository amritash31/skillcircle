import { useState } from "react";
import { geocode, hasMapsKey, PRESET_PLACES } from "../lib/maps";
import MapView from "./MapView";
import { Alert, Button, Field, Input } from "./ui";

export interface LocValue { latitude: number | null; longitude: number | null; location_label: string; discovery_radius_km: number }
/** Explains why location is needed, then lets people share it OR type a place. Coordinates stay private; others only see approximate distance. */
export default function LocationPicker({ value, onChange, showRadius = true }: { value: LocValue; onChange: (v: LocValue) => void; showRadius?: boolean }) {
  const [text, setText] = useState(""); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const has = value.latitude != null && value.longitude != null;
  const set = (lat: number, lng: number, label: string) => onChange({ ...value, latitude: Math.round(lat * 1e5) / 1e5, longitude: Math.round(lng * 1e5) / 1e5, location_label: label });

  const useMine = () => {
    setMsg(null);
    if (!navigator.geolocation) return setMsg({ tone: "error", text: "Your browser can't share location. Type a place below instead." });
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setBusy(false); set(pos.coords.latitude, pos.coords.longitude, "Near me"); setMsg({ tone: "info", text: "Got it. You can rename the area or move the pin by typing a place." }); },
      (err) => { setBusy(false); setMsg({ tone: "error", text: err.code === err.PERMISSION_DENIED ? "No problem: location permission was declined. Type your area below instead." : "We couldn't get your location. Type your area below instead." }); },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
  };
  const search = async () => {
    if (!text.trim()) return;
    setBusy(true); setMsg(null);
    const p = await geocode(text); setBusy(false);
    if (p) { set(p.lat, p.lng, p.label); setText(""); }
    else setMsg({ tone: "error", text: hasMapsKey ? "We couldn't find that place. Try a neighbourhood or city name." : `Demo mode only knows a few cities: ${PRESET_PLACES.map((x) => x.label).join(", ")}. Pick one below.` });
  };

  return (
    <div className="space-y-4">
      <p className="rounded-2xl bg-forest-50 p-3 text-sm text-forest-800">
        <b>Why we ask:</b> to show you people nearby. Other members only ever see an <b>approximate distance</b> (like “about 3 km away”), never your address or exact position.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="soft" onClick={useMine} loading={busy}>📍 Use my current location</Button>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void search(); }} className="flex items-end gap-2">
        <div className="flex-1"><Field label="Or type your area" hint={hasMapsKey ? "A neighbourhood or city is enough." : "Demo mode: choose from the quick picks."}>{(p) => <Input {...p} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Indiranagar, Bengaluru" />}</Field></div>
        <Button type="submit" variant="outline" loading={busy}>Find</Button>
      </form>
      <div className="flex flex-wrap gap-2" aria-label="Quick picks">
        {PRESET_PLACES.map((p) => <button key={p.label} type="button" onClick={() => set(p.lat, p.lng, p.label)} className="chip bg-cream-200 text-ink-500 hover:bg-forest-100">{p.label}</button>)}
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {has && (
        <>
          <Field label="Area name (shown to others)">{(p) => <Input {...p} maxLength={80} value={value.location_label} onChange={(e) => onChange({ ...value, location_label: e.target.value })} />}</Field>
          {showRadius && (
            <div>
              <label htmlFor="radius" className="flex justify-between text-sm font-bold text-forest-700"><span>How far will you go?</span><span>{value.discovery_radius_km} km</span></label>
              <input id="radius" type="range" min={5} max={100} step={5} value={value.discovery_radius_km} onChange={(e) => onChange({ ...value, discovery_radius_km: Number(e.target.value) })} className="mt-2 w-full accent-forest-600" />
            </div>
          )}
          <MapView center={{ lat: value.latitude!, lng: value.longitude! }} radiusKm={showRadius ? value.discovery_radius_km : undefined} height={260} onPick={(lat, lng) => set(lat, lng, value.location_label || "Pinned area")} />
          <p className="text-xs text-ink-400">Tip: click the map to move your pin.</p>
        </>
      )}
    </div>
  );
}
