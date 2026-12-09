/** Google Maps JavaScript API loader. Returns null when no key is configured or loading fails, so callers can show the demo fallback. */
const KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || "";
export const hasMapsKey = KEY.length > 0;

let pending: Promise<boolean> | null = null;
export type MapsStatus = "no-key" | "loading" | "ready" | "failed";
let status: MapsStatus = hasMapsKey ? "loading" : "no-key";
export const getMapsStatus = () => status;

export function loadGoogleMaps(): Promise<boolean> {
  if (!hasMapsKey) return Promise.resolve(false);
  if (pending) return pending;
  pending = new Promise<boolean>((resolve) => {
    if (typeof google !== "undefined" && google.maps) { status = "ready"; return resolve(true); }
    // Google calls this global when the key is rejected (bad key, referrer not allowed, API not enabled, billing off).
    (window as any).gm_authFailure = () => { status = "failed"; resolve(false); window.dispatchEvent(new Event("gmaps-status")); };
    (window as any).__gmapsReady = () => { status = "ready"; resolve(true); window.dispatchEvent(new Event("gmaps-status")); };
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(KEY)}&callback=__gmapsReady&loading=async&v=weekly`;
    s.async = true; s.defer = true;
    s.onerror = () => { status = "failed"; resolve(false); window.dispatchEvent(new Event("gmaps-status")); };
    document.head.appendChild(s);
  });
  return pending;
}

export interface Place { label: string; lat: number; lng: number }
/** City-level presets used by the demo fallback (and as quick picks). Coordinates are city centres, not addresses. */
export const PRESET_PLACES: Place[] = [
  { label: "Bengaluru", lat: 12.9716, lng: 77.5946 }, { label: "Delhi", lat: 28.6139, lng: 77.209 }, { label: "Mumbai", lat: 19.076, lng: 72.8777 },
  { label: "Chennai", lat: 13.0827, lng: 80.2707 }, { label: "Kolkata", lat: 22.5726, lng: 88.3639 }, { label: "Hyderabad", lat: 17.385, lng: 78.4867 },
  { label: "Pune", lat: 18.5204, lng: 73.8567 }, { label: "Jaipur", lat: 26.9124, lng: 75.7873 },
];

/** Turn typed text into coordinates. Uses Google's Geocoder when available, otherwise the preset list. */
export async function geocode(text: string): Promise<Place | null> {
  const q = text.trim();
  if (!q) return null;
  if (await loadGoogleMaps()) {
    try {
      const res = await new google.maps.Geocoder().geocode({ address: q });
      const r = res.results[0];
      if (r) return { label: shortLabel(r), lat: r.geometry.location.lat(), lng: r.geometry.location.lng() };
    } catch { /* fall through to presets */ }
    return null;
  }
  const low = q.toLowerCase();
  return PRESET_PLACES.find((p) => p.label.toLowerCase().includes(low) || low.includes(p.label.toLowerCase())) ?? null;
}
function shortLabel(r: google.maps.GeocoderResult): string {
  const parts = r.address_components.filter((c) => c.types.some((t) => ["sublocality", "locality", "administrative_area_level_1"].includes(t))).map((c) => c.long_name);
  return (parts.slice(0, 2).join(", ") || r.formatted_address).slice(0, 80);
}

/** Great-circle distance in km (used only by the fallback map layout). */
export function haversine(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371, rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(bLat - aLat), dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
