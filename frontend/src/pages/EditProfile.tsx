import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage, fieldErrors } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { OwnProfile } from "../lib/types";
import LocationPicker, { type LocValue } from "../components/LocationPicker";
import { PageHeader } from "../components/Layouts";
import { PhotoUploader } from "../components/Media";
import SkillPicker from "../components/SkillPicker";
import VisibilityControls from "../components/VisibilityControls";
import VerificationPanel from "../components/VerificationPanel";
import { Alert, Button, Field, Input, OptionTile, Select, Spinner, Textarea, useToast } from "../components/ui";

function Section({ title, children, onSave, saving, error, id }: { title: string; children: React.ReactNode; onSave?: () => void; saving?: boolean; error?: string | null; id?: string }) {
  return (
    <section id={id} className="card space-y-4 p-6"><h2 className="text-2xl font-bold">{title}</h2>{children}{error && <Alert>{error}</Alert>}{onSave && <Button loading={saving} onClick={onSave}>Save changes</Button>}</section>
  );
}

export default function EditProfile() {
  const { config, refresh } = useAuth(); const toast = useToast();
  const [p, setP] = useState<OwnProfile | null>(null); const [loadErr, setLoadErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null); const [errs, setErrs] = useState<Record<string, string | null>>({}); const [fe, setFe] = useState<Record<string, string>>({});
  const [basics, setBasics] = useState({ display_name: "", bio: "", pronouns: "" });
  const [teach, setTeach] = useState<string[]>([]); const [levels, setLevels] = useState<Record<string, { level: string; description: string }>>({}); const [learn, setLearn] = useState<string[]>([]);
  const [fmt, setFmt] = useState("both"); const [avail, setAvail] = useState<string[]>([]); const [arr, setArr] = useState(""); const [req, setReq] = useState("");
  const [loc, setLoc] = useState<LocValue>({ latitude: null, longitude: null, location_label: "", discovery_radius_km: 25 }); const [online, setOnline] = useState(false);

  const hydrate = (x: OwnProfile) => {
    setP(x); setBasics({ display_name: x.display_name, bio: x.bio ?? "", pronouns: x.pronouns ?? "" });
    setTeach(x.offers.map((o) => o.skill.name)); setLevels(Object.fromEntries(x.offers.map((o) => [o.skill.name, { level: o.level ?? "intermediate", description: o.description ?? "" }]))); setLearn(x.wants.map((o) => o.skill.name));
    setFmt(x.exchange_format); setAvail(x.availability); setArr(x.learning_arrangements ?? ""); setReq(x.requirements ?? "");
    setLoc({ latitude: x.latitude, longitude: x.longitude, location_label: x.location_label ?? "", discovery_radius_km: x.discovery_radius_km }); setOnline(!x.has_location);
  };
  useEffect(() => { api<OwnProfile>("/profiles/me").then(hydrate).catch((e) => setLoadErr(errorMessage(e))); }, []);

  const save = async (key: string, body: object, msg = "Saved.") => {
    setBusy(key); setErrs((e) => ({ ...e, [key]: null })); setFe({});
    try { hydrate(await api<OwnProfile>("/profiles/me", { method: "PATCH", body })); await refresh(); toast(msg); }
    catch (e) { setErrs((x) => ({ ...x, [key]: errorMessage(e) })); setFe(fieldErrors(e)); } finally { setBusy(null); }
  };

  if (loadErr) return <Alert>{loadErr}</Alert>;
  if (!p || !config) return <div className="grid place-items-center py-24"><Spinner label="Loading" /></div>;
  const o = config.options;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Edit profile" subtitle="Changes are saved to your account when you press Save in each section." actions={<Link to="/my-profile" className="btn-soft">View my profile</Link>} />
      <Section title="Photo"><PhotoUploader profile={p} onChange={hydrate} /></Section>

      <Section title="The basics" saving={busy === "basics"} error={errs.basics} onSave={() => save("basics", { display_name: basics.display_name.trim(), bio: basics.bio.trim(), pronouns: basics.pronouns.trim() || undefined })}>
        <Field label="Display name" error={fe.display_name}>{(f) => <Input {...f} maxLength={60} value={basics.display_name} onChange={(e) => setBasics({ ...basics, display_name: e.target.value })} />}</Field>
        <Field label="About me" error={fe.bio} hint={`${basics.bio.trim().length}/500`}>{(f) => <Textarea {...f} rows={5} maxLength={500} value={basics.bio} onChange={(e) => setBasics({ ...basics, bio: e.target.value })} />}</Field>
        <Field label="Pronouns" error={fe.pronouns}>{(f) => <Input {...f} list="pronoun-list" maxLength={40} value={basics.pronouns} onChange={(e) => setBasics({ ...basics, pronouns: e.target.value })} />}</Field>
        <datalist id="pronoun-list">{o.pronouns.filter((x) => x.value !== "custom").map((x) => <option key={x.value} value={x.value} />)}</datalist>
      </Section>

      <Section title="Skills I can teach" saving={busy === "teach"} error={errs.teach} onSave={() => save("teach", { offers: teach.map((name) => ({ name, level: levels[name]?.level || "intermediate", description: levels[name]?.description?.trim() || null })) })}>
        <SkillPicker label="Skills you can teach" value={teach} onChange={setTeach} max={10} />
        {teach.map((n) => (<div key={n} className="grid gap-3 rounded-2xl bg-cream-200 p-3 sm:grid-cols-[10rem_1fr]"><div className="sm:col-span-2 font-bold text-forest-700">{n}</div>
          <Select aria-label={`${n} level`} value={levels[n]?.level || "intermediate"} onChange={(e) => setLevels({ ...levels, [n]: { ...(levels[n] ?? { description: "" }), level: e.target.value } })}>{o.skill_levels.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}</Select>
          <Input aria-label={`${n} description`} maxLength={160} placeholder="Optional: what you can teach" value={levels[n]?.description || ""} onChange={(e) => setLevels({ ...levels, [n]: { ...(levels[n] ?? { level: "intermediate" }), description: e.target.value } })} /></div>))}
      </Section>

      <Section title="What I want to learn" saving={busy === "learn"} error={errs.learn} onSave={() => save("learn", { wants: learn.map((name) => ({ name })) })}><SkillPicker label="Skills you want to learn" value={learn} onChange={setLearn} max={10} tone="coral" /></Section>

      <Section title="Exchange & availability" saving={busy === "format"} error={errs.format} onSave={() => save("format", { exchange_format: fmt, availability: avail, learning_arrangements: arr.trim(), requirements: req.trim() })}>
        <div role="radiogroup" aria-label="Exchange format" className="grid gap-2 sm:grid-cols-3">{o.exchange_formats.map((x) => <OptionTile key={x.value} selected={fmt === x.value} onClick={() => setFmt(x.value)}>{x.label}</OptionTile>)}</div>
        <div role="group" aria-label="Availability" className="grid gap-2 sm:grid-cols-2">{o.availability.map((x) => { const on = avail.includes(x.value); return <OptionTile multi key={x.value} selected={on} onClick={() => setAvail(on ? avail.filter((a) => a !== x.value) : [...avail, x.value])}>{x.label}</OptionTile>; })}</div>
        <Field label="Preferred arrangements" optional>{(f) => <Textarea {...f} rows={2} maxLength={500} value={arr} onChange={(e) => setArr(e.target.value)} />}</Field>
        <Field label="Requirements & accessibility notes" optional>{(f) => <Textarea {...f} rows={3} maxLength={500} value={req} onChange={(e) => setReq(e.target.value)} />}</Field>
      </Section>

      <Section title="Location & radius" saving={busy === "loc"} error={errs.loc} onSave={() => save("loc", { location: online ? { mode: "online_only" } : { mode: "physical", ...loc } }, "Location updated.")}>
        <OptionTile selected={online} onClick={() => { setOnline(!online); if (!online) setFmt("online"); }}>Online only: don't store or share a location</OptionTile>
        {!online && <LocationPicker value={loc} onChange={setLoc} />}
      </Section>

      <Section title="Who can see what" id="visibility"><p className="text-sm text-ink-500">Optional details stay private unless you choose to show them. Changes apply instantly.</p><VisibilityControls prefs={p.preferences} onChange={(pr) => setP({ ...p, preferences: pr })} /></Section>
      <Section title="Verification"><VerificationPanel v={p.verification} onChange={(v) => setP({ ...p, verification: v })} /></Section>
      <p className="text-center text-sm text-ink-500">Need to manage videos? <Link to="/my-profile#videos" className="font-bold text-forest-600 underline">My videos</Link> · Delete your account in <Link to="/settings#danger" className="font-bold text-forest-600 underline">Settings</Link></p>
    </div>
  );
}
