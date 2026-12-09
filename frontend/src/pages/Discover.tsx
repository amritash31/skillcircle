import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { DiscoveryPage, OwnProfile, PublicProfile, Skill } from "../lib/types";
import LocationPicker, { type LocValue } from "../components/LocationPicker";
import MapView from "../components/MapView";
import ProfileCard from "../components/ProfileCard";
import { Alert, Button, EmptyState, Modal, Select, Spinner, cx, useToast } from "../components/ui";

type Role = "any" | "teach" | "want";
const ROLE: Record<Role, string> = { any: "Anyone", teach: "People who teach it", want: "People who want to learn it" };
const SUGGESTED = ["Photography", "Guitar", "Illustration", "Yoga", "Web development", "Baking", "Dance", "Spanish"];

export default function Discover() {
  const { config } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const searchRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState(""); const [dq, setDq] = useState(""); const [role, setRole] = useState<Role>("any");
  const [format, setFormat] = useState(""); const [availability, setAvailability] = useState(""); const [category, setCategory] = useState("");
  const [radius, setRadius] = useState<number | null>(null); const [sort, setSort] = useState<"best" | "distance" | "newest">("best");
  const [view, setView] = useState<"list" | "map">("list");
  const [items, setItems] = useState<PublicProfile[]>([]); const [meta, setMeta] = useState<Pick<DiscoveryPage, "total" | "has_more" | "viewer_has_location" | "radius_km"> | null>(null);
  const [page, setPage] = useState(1); const [loading, setLoading] = useState(true); const [more, setMore] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [me, setMe] = useState<OwnProfile | null>(null); const [locOpen, setLocOpen] = useState(false); const [temp, setTemp] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [showFilters, setShowFilters] = useState(false); const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => { api<OwnProfile>("/profiles/me").then(setMe).catch(() => undefined); }, []);
  useEffect(() => { if (sp.get("focus") === "search") searchRef.current?.focus(); }, [sp]);
  useEffect(() => { const t = setTimeout(() => setDq(q.trim()), 350); return () => clearTimeout(t); }, [q]);

  const params = useMemo(() => {
    const p: Record<string, unknown> = { sort, format: format || undefined, availability: availability || undefined, category: category || undefined, radius_km: radius ?? undefined, lat: temp?.lat, lng: temp?.lng };
    if (dq) { if (role === "teach") p.teaches = dq; else if (role === "want") p.wants = dq; else p.q = dq; }
    return p;
  }, [dq, role, format, availability, category, radius, sort, temp]);

  const abort = useRef<AbortController | null>(null);
  const fetchPage = useCallback(async (pg: number, append: boolean) => {
    abort.current?.abort(); const ctl = new AbortController(); abort.current = ctl;
    append ? setMore(true) : setLoading(true); setErr(null);
    try {
      const r = await api<DiscoveryPage>("/discovery", { query: { ...params, page: pg, page_size: 12 }, signal: ctl.signal });
      setItems((cur) => (append ? [...cur, ...r.items] : r.items)); setMeta({ total: r.total, has_more: r.has_more, viewer_has_location: r.viewer_has_location, radius_km: r.radius_km }); setPage(pg);
    } catch (e: any) { if (e?.name !== "AbortError") setErr(errorMessage(e)); }
    finally { if (!ctl.signal.aborted) { setLoading(false); setMore(false); } }
  }, [params]);
  useEffect(() => { void fetchPage(1, false); }, [fetchPage]);

  const markers = useMemo(() => items.filter((i) => i.approx_location).map((i) => ({ id: i.id, lat: i.approx_location!.latitude, lng: i.approx_location!.longitude, label: i.display_name, sub: i.distance_label ?? undefined })), [items]);
  const center = temp ? { lat: temp.lat, lng: temp.lng } : me?.latitude != null && me?.longitude != null ? { lat: me.latitude, lng: me.longitude } : null;
  const effRadius = radius ?? meta?.radius_km ?? me?.discovery_radius_km ?? 25;
  const filtersActive = [format, availability, category].filter(Boolean).length + (radius ? 1 : 0);
  const reset = () => { setFormat(""); setAvailability(""); setCategory(""); setRadius(null); setTemp(null); setQ(""); setRole("any"); };

  const [loc, setLoc] = useState<LocValue>({ latitude: null, longitude: null, location_label: "", discovery_radius_km: 25 });
  const openLoc = () => { setLoc({ latitude: me?.latitude ?? null, longitude: me?.longitude ?? null, location_label: me?.location_label ?? "", discovery_radius_km: me?.discovery_radius_km ?? 25 }); setLocOpen(true); };
  const saveLoc = async () => {
    try { const p = await api<OwnProfile>("/profiles/me", { method: "PATCH", body: { location: { mode: "physical", ...loc } } }); setMe(p); setTemp(null); setRadius(null); setLocOpen(false); toast("Your area was updated."); }
    catch (e) { toast(errorMessage(e), "error"); }
  };
  const [skills, setSkills] = useState<Skill[]>([]);
  useEffect(() => { if (showFilters && !skills.length) api<Skill[]>("/skills").then(setSkills).catch(() => undefined); }, [showFilters, skills.length]);
  const selectedProfile = items.find((i) => i.id === selected);

  return (
    <div className="space-y-6">
      <section aria-label="Search" className="card space-y-4 p-4 sm:p-6">
        <form role="search" onSubmit={(e) => e.preventDefault()} className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <svg viewBox="0 0 20 20" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-forest-600" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="9" cy="9" r="6" /><path d="M14 14l4 4" strokeLinecap="round" /></svg>
            <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search by skill, person or keyword" placeholder="What would you like to learn?" className="input !rounded-full !py-3.5 pl-12 text-lg" />
          </div>
          <Select aria-label="Who to look for" value={role} onChange={(e) => setRole(e.target.value as Role)} className="!rounded-full sm:max-w-[15rem]">{(Object.keys(ROLE) as Role[]).map((r) => <option key={r} value={r}>{ROLE[r]}</option>)}</Select>
        </form>
        <div className="flex flex-wrap items-center gap-2">
          {SUGGESTED.map((s) => <button key={s} type="button" onClick={() => { setQ(s); setRole(role === "any" ? "teach" : role); }} className={cx("chip !text-sm !px-3 !py-1.5 transition", q === s ? "bg-forest-600 text-white" : "bg-forest-50 text-forest-700 hover:bg-forest-100")}>{s}</button>)}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters} className="btn-soft">Filters{filtersActive > 0 && <span className="grid h-5 w-5 place-items-center rounded-full bg-coral-500 text-xs text-white">{filtersActive}</span>}</button>
          <div className="flex items-center gap-2">
            <Select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as any)} className="!w-auto !rounded-full !py-2 text-sm"><option value="best">Best match</option><option value="distance">Nearest</option><option value="newest">Newest</option></Select>
            <div role="group" aria-label="View" className="flex overflow-hidden rounded-full border-2 border-forest-600 text-sm font-bold">
              {(["list", "map"] as const).map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={cx("px-4 py-1.5 capitalize", view === v ? "bg-forest-600 text-white" : "text-forest-700")}>{v}</button>)}
            </div>
          </div>
        </div>
        {showFilters && (
          <div className="grid gap-4 rounded-2xl bg-cream-200 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <div><label htmlFor="f-dist" className="text-sm font-bold text-forest-700">Distance: {effRadius} km</label><input id="f-dist" type="range" min={5} max={200} step={5} value={effRadius} onChange={(e) => setRadius(Number(e.target.value))} className="mt-2 w-full accent-forest-600" /></div>
            <div><label htmlFor="f-fmt" className="text-sm font-bold text-forest-700">Exchange format</label><Select id="f-fmt" value={format} onChange={(e) => setFormat(e.target.value)} className="mt-1 !py-2"><option value="">Any</option><option value="in_person">In person</option><option value="online">Online</option></Select></div>
            <div><label htmlFor="f-av" className="text-sm font-bold text-forest-700">Availability</label><Select id="f-av" value={availability} onChange={(e) => setAvailability(e.target.value)} className="mt-1 !py-2"><option value="">Any time</option>{config?.options.availability.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></div>
            <div><label htmlFor="f-cat" className="text-sm font-bold text-forest-700">Skill category</label><Select id="f-cat" value={category} onChange={(e) => setCategory(e.target.value)} className="mt-1 !py-2"><option value="">All categories</option>{config?.options.skill_categories.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></div>
            <div className="sm:col-span-2 lg:col-span-4"><Button variant="ghost" onClick={reset}>Clear all</Button></div>
          </div>
        )}
      </section>

      <section aria-label="Nearby community" aria-busy={loading}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold sm:text-3xl">{dq ? `Results for “${dq}”` : "Your nearby community"}</h1>
          <div className="flex items-center gap-2 text-sm text-ink-500">
            {meta && <span>{meta.total} {meta.total === 1 ? "person" : "people"}</span>}
            <span aria-hidden>·</span>
            <span>{temp ? `Searching around ${temp.label}` : me?.location_label ? `Around ${me.location_label}, ${effRadius} km` : me?.has_location === false ? "Online swaps" : ""}</span>
            <button type="button" onClick={openLoc} className="font-bold text-forest-600 underline">Change location</button>
          </div>
        </div>
        {meta && !meta.viewer_has_location && <div className="mb-4"><Alert tone="info" action={<Button variant="soft" onClick={openLoc}>Set my area</Button>}>You haven't shared a location, so you're seeing people open to online swaps. Set your area to find people nearby.</Alert></div>}

        {err ? <Alert action={<Button variant="ghost" onClick={() => fetchPage(1, false)}>Try again</Button>} title="We couldn't load the community">{err}</Alert>
          : loading ? <div className="grid place-items-center py-20"><Spinner label="Finding people near you" /></div>
          : items.length === 0 ? <EmptyState title="No one matches yet" icon="🔭" action={<div className="flex gap-2"><Button variant="soft" onClick={reset}>Clear filters</Button><Button variant="outline" onClick={() => { setRadius(100); setShowFilters(true); }}>Widen the search</Button></div>}>Try a broader skill, a bigger distance, or online swaps. New members join all the time.</EmptyState>
          : view === "map" ? (
            <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
              <MapView center={center} radiusKm={effRadius} markers={markers} height={480} onMarkerClick={setSelected} />
              <div className="space-y-3">
                {selectedProfile ? <ProfileCard p={selectedProfile} /> : <p className="card p-6 text-sm text-ink-500">Tap a dot on the map to preview a member. Pins are placed at a rounded, approximate area, never someone's home.</p>}
                {items.filter((i) => !i.approx_location).length > 0 && <p className="text-xs text-ink-400">{items.filter((i) => !i.approx_location).length} online-only member(s) are shown in the list view.</p>}
              </div>
            </div>
          ) : (
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{items.map((p) => <li key={p.id}><ProfileCard p={p} /></li>)}</ul>
          )}
        {!loading && !err && meta?.has_more && view === "list" && <div className="mt-8 text-center"><Button variant="outline" loading={more} onClick={() => fetchPage(page + 1, true)}>Show more people</Button></div>}
      </section>

      <Modal open={locOpen} onClose={() => setLocOpen(false)} title="Change location" footer={<>
        <Button variant="ghost" onClick={() => setLocOpen(false)}>Cancel</Button>
        <Button variant="soft" disabled={loc.latitude == null} onClick={() => { setTemp({ lat: loc.latitude!, lng: loc.longitude!, label: loc.location_label || "this place" }); setRadius(loc.discovery_radius_km); setLocOpen(false); }}>Search here just this time</Button>
        <Button disabled={loc.latitude == null} onClick={saveLoc}>Save as my area</Button></>}>
        <LocationPicker value={loc} onChange={setLoc} />
      </Modal>
      <p className="sr-only"><Link to="/messages" onClick={(e) => { e.preventDefault(); nav("/messages"); }}>Messages</Link></p>
    </div>
  );
}
