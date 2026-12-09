import { useEffect, useMemo, useRef, useState } from "react";
import { getMapsStatus, haversine, hasMapsKey, loadGoogleMaps } from "../lib/maps";
import { Alert } from "./ui";

export interface MapMarker { id: string; lat: number; lng: number; label: string; sub?: string }
interface Props {
  center: { lat: number; lng: number } | null; radiusKm?: number; markers?: MapMarker[]; height?: number;
  onMarkerClick?: (id: string) => void; onPick?: (lat: number, lng: number) => void; centerLabel?: string; showCenter?: boolean;
}

/** Real Google Map when a key works; otherwise a clearly-labelled demo map. Never pretends to be Google Maps. */
export default function MapView(p: Props) {
  const [ok, setOk] = useState<boolean | null>(hasMapsKey ? null : false);
  useEffect(() => {
    if (!hasMapsKey) return;
    let live = true;
    loadGoogleMaps().then((r) => live && setOk(r));
    const onStatus = () => live && setOk(getMapsStatus() === "ready");
    window.addEventListener("gmaps-status", onStatus);
    return () => { live = false; window.removeEventListener("gmaps-status", onStatus); };
  }, []);
  if (ok === null) return <div style={{ height: p.height ?? 360 }} className="grid place-items-center rounded-3xl bg-cream-200 text-sm text-ink-400">Loading map…</div>;
  return ok ? <GoogleMapInner {...p} /> : <FallbackMap {...p} reason={hasMapsKey ? "failed" : "no-key"} />;
}

function GoogleMapInner({ center, radiusKm, markers = [], height = 360, onMarkerClick, onPick, showCenter = true }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const layers = useRef<{ markers: google.maps.Marker[]; circle?: google.maps.Circle; me?: google.maps.Marker }>({ markers: [] });
  const cb = useRef({ onMarkerClick, onPick }); cb.current = { onMarkerClick, onPick };

  useEffect(() => {
    if (!el.current || map.current) return;
    map.current = new google.maps.Map(el.current, { center: center ?? { lat: 20.59, lng: 78.96 }, zoom: center ? 11 : 4, streetViewControl: false, mapTypeControl: false, fullscreenControl: false, clickableIcons: false });
    map.current.addListener("click", (e: google.maps.MapMouseEvent) => { if (e.latLng && cb.current.onPick) cb.current.onPick(e.latLng.lat(), e.latLng.lng()); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = map.current; if (!m) return;
    const L = layers.current;
    L.markers.forEach((x) => x.setMap(null)); L.markers = [];
    L.circle?.setMap(null); L.me?.setMap(null);
    const bounds = new google.maps.LatLngBounds();
    if (center && showCenter) {
      L.me = new google.maps.Marker({ position: center, map: m, title: "Your area", icon: { path: google.maps.SymbolPath.CIRCLE, scale: 8, fillColor: "#e0654f", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 3 } });
      if (radiusKm) {
        L.circle = new google.maps.Circle({ map: m, center, radius: radiusKm * 1000, strokeColor: "#1f4d3a", strokeOpacity: 0.6, strokeWeight: 1, fillColor: "#2f6b4f", fillOpacity: 0.08, clickable: false });
        const b = L.circle.getBounds(); if (b) bounds.union(b);
      } else bounds.extend(center);
    }
    for (const mk of markers) {
      const g = new google.maps.Marker({ position: { lat: mk.lat, lng: mk.lng }, map: m, title: mk.label, icon: { path: google.maps.SymbolPath.CIRCLE, scale: 9, fillColor: "#1f4d3a", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2 } });
      g.addListener("click", () => cb.current.onMarkerClick?.(mk.id));
      L.markers.push(g); bounds.extend(g.getPosition()!);
    }
    if (!bounds.isEmpty()) m.fitBounds(bounds, 40);
    else if (center) m.setCenter(center);
  }, [center?.lat, center?.lng, radiusKm, markers, showCenter]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} role="application" aria-label="Map" style={{ height }} className="w-full overflow-hidden rounded-3xl border border-cream-300" />;
}

/** Local, key-free stand-in: markers are laid out by their real offset from the centre, on rings. It is NOT Google Maps. */
function FallbackMap({ center, radiusKm = 25, markers = [], height = 360, onMarkerClick, onPick, reason, showCenter = true }: Props & { reason: "no-key" | "failed" }) {
  const box = useRef<HTMLDivElement>(null);
  const R = Math.max(radiusKm, 1);
  const pts = useMemo(() => {
    if (!center) return [];
    return markers.map((m) => {
      const dx = haversine(center.lat, center.lng, center.lat, m.lng) * (m.lng >= center.lng ? 1 : -1);
      const dy = haversine(center.lat, center.lng, m.lat, center.lng) * (m.lat >= center.lat ? 1 : -1);
      const span = R * 1.25; // half-width of the view in km
      return { ...m, x: 50 + (dx / span) * 50, y: 50 - (dy / span) * 50 };
    }).filter((p) => p.x > 2 && p.x < 98 && p.y > 2 && p.y < 98);
  }, [center, markers, R]);
  const click = (e: React.MouseEvent) => {
    if (!onPick || !center || !box.current) return;
    const r = box.current.getBoundingClientRect(); const span = R * 1.25;
    const dx = ((e.clientX - r.left) / r.width - 0.5) * 2 * span, dy = -((e.clientY - r.top) / r.height - 0.5) * 2 * span;
    onPick(center.lat + dy / 111, center.lng + dx / (111 * Math.cos((center.lat * Math.PI) / 180)));
  };
  return (
    <div className="space-y-2">
      <div ref={box} onClick={click} style={{ height }} className="relative w-full overflow-hidden rounded-3xl border border-dashed border-forest-200 bg-[radial-gradient(circle_at_30%_20%,#e6dff3_0,transparent_45%),radial-gradient(circle_at_75%_80%,#d5e6dc_0,transparent_50%)] bg-cream-200" role="img" aria-label="Demo map showing nearby members as dots">
        <svg className="absolute inset-0 h-full w-full text-forest-200" aria-hidden><defs><pattern id="g" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="currentColor" strokeWidth=".6" /></pattern></defs><rect width="100%" height="100%" fill="url(#g)" /></svg>
        {center && [0.33, 0.66, 1].map((f) => <div key={f} aria-hidden className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-forest-500/40" style={{ width: `${(f / 1.25) * 100}%`, aspectRatio: "1", }} />)}
        {center && showCenter && <span className="absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-coral-500 shadow" title="Your area" />}
        {pts.map((m) => (
          <button key={m.id} type="button" onClick={(e) => { e.stopPropagation(); onMarkerClick?.(m.id); }} title={m.label} aria-label={`${m.label}${m.sub ? ", " + m.sub : ""}`}
            className="absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-forest-600 shadow transition hover:scale-125 focus-visible:scale-125" style={{ left: `${m.x}%`, top: `${m.y}%` }} />
        ))}
        {!center && <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-ink-400">Set your area to see who's nearby.</p>}
        <span className="absolute bottom-2 left-2 rounded-full bg-white/90 px-3 py-1 text-xs font-bold text-forest-700">Demo map: not Google Maps · rings show the radius</span>
      </div>
      <Alert tone="info">
        {reason === "no-key"
          ? <>Google Maps isn't configured, so you're seeing a simple demo map. Add <code>VITE_GOOGLE_MAPS_API_KEY</code> to <code>frontend/.env</code> to use the real map. Everything else works as normal.</>
          : <>Google Maps couldn't load (check the key, allowed website, enabled APIs and billing). Showing the demo map instead.</>}
      </Alert>
    </div>
  );
}
