import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, api, errorMessage, fieldErrors } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { OnboardingProgress, OwnProfile, Video } from "../lib/types";
import LocationPicker from "../components/LocationPicker";
import { PhotoUploader, VideoUploader, VideoPlayer } from "../components/Media";
import SkillPicker from "../components/SkillPicker";
import VerificationPanel from "../components/VerificationPanel";
import { Alert, Button, Chip, Field, Input, Logo, OptionTile, ProgressBar, Select, Spinner, Textarea, Toggle } from "../components/ui";

type Form = Record<string, any>;

function TagInput({ value, onChange, label }: { value: string[]; onChange: (v: string[]) => void; label: string }) {
  const [t, setT] = useState("");
  const add = () => { const v = t.trim(); if (v && !value.includes(v) && value.length < 10) onChange([...value, v]); setT(""); };
  return (
    <div className="space-y-2">
      <Input aria-label={label} value={t} maxLength={40} placeholder="Type and press Enter" onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
      <ul className="flex flex-wrap gap-2">{value.map((v) => <li key={v}><Chip tone="lavender" className="!text-sm !px-3 !py-1.5">{v}<button type="button" aria-label={`Remove ${v}`} className="ml-1" onClick={() => onChange(value.filter((x) => x !== v))}>×</button></Chip></li>)}</ul>
    </div>
  );
}

export default function Onboarding() {
  const { config, refresh, session } = useAuth();
  const nav = useNavigate();
  const [progress, setProgress] = useState<OnboardingProgress | null>(null);
  const [form, setForm] = useState<Form>({});
  const [idx, setIdx] = useState(0);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [fe, setFe] = useState<Record<string, string>>({});
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [profile, setProfile] = useState<OwnProfile | null>(null); const [videos, setVideos] = useState<Video[]>([]);
  const [pronounCustom, setPronounCustom] = useState(false);
  const [mode, setMode] = useState<"physical" | "online_only" | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    setLoadErr(null);
    try {
      const [p, me, v] = await Promise.all([api<OnboardingProgress>("/onboarding/progress"), api<OwnProfile>("/profiles/me"), api<Video[]>("/profiles/me/videos")]);
      if (p.completed) { await refresh(); nav("/discover", { replace: true }); return; }
      const d = p.draft;
      setForm({
        display_name: d.name?.display_name ?? "", date_of_birth: d.birthdate?.date_of_birth ?? "", age_confirmed: !!d.birthdate?.age_confirmed,
        gender: d.gender?.gender ?? null, gender_custom: d.gender?.gender_custom ?? "", gender_show: !!d.gender?.show_on_profile,
        sexuality: d.sexuality?.sexuality ?? null, sexuality_custom: d.sexuality?.sexuality_custom ?? "", sexuality_show: !!d.sexuality?.show_on_profile,
        pronouns: d.pronouns?.pronouns ?? "", pronouns_show: d.pronouns?.show_on_profile ?? true, bio: d.about?.bio ?? "",
        teach: (d.teach?.skills ?? []).map((s: any) => s.name ?? s), learn: (d.learn?.skills ?? []).map((s: any) => s.name ?? s),
        levels: Object.fromEntries((d.levels?.offers ?? []).map((o: any) => [o.name, { level: o.level, description: o.description ?? "" }])),
        latitude: d.location?.latitude ?? null, longitude: d.location?.longitude ?? null, location_label: d.location?.location_label ?? "", discovery_radius_km: d.location?.discovery_radius_km ?? 25, share_approx_location: d.location?.share_approx_location ?? true,
        exchange_format: d.format?.exchange_format ?? "both", availability: d.availability?.availability ?? [], learning_arrangements: d.availability?.learning_arrangements ?? "",
        requirements: d.requirements?.requirements ?? "", interests: d.requirements?.interests ?? [],
      });
      const pr = d.pronouns?.pronouns ?? "";
      setPronounCustom(!!pr && !(config?.options.pronouns ?? []).some((o) => o.value === pr && o.value !== "custom"));
      setMode(d.location?.mode ?? null);
      setProgress(p); setProfile(me); setVideos(v);
      const i = p.steps.findIndex((s) => s.key === p.current_step); setIdx(i < 0 ? 0 : i);
    } catch (e) { setLoadErr(errorMessage(e)); }
  }, [nav, refresh, config]);
  // Load once. (A second, late response would overwrite what the person has already typed.)
  const started = useRef(false);
  useEffect(() => { if (config && !started.current) { started.current = true; void load(); } }, [config]); // eslint-disable-line react-hooks/exhaustive-deps

  const steps = progress?.steps ?? [];
  const step = steps[idx];
  // Move focus to the new question only when the step changes (not on every keystroke).
  const stepKey = step?.key;
  useEffect(() => { if (stepKey && idx > 0) headingRef.current?.focus(); }, [stepKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (patch: Form) => { setForm((f) => ({ ...f, ...patch })); setErr(null); setFe({}); };
  const offered: string[] = form.teach ?? [];

  const payload = useMemo(() => {
    const f = form;
    switch (step?.key) {
      case "name": return { display_name: f.display_name.trim() };
      case "birthdate": return { date_of_birth: f.date_of_birth, age_confirmed: f.age_confirmed };
      case "gender": return { gender: f.gender, gender_custom: f.gender === "self_describe" ? f.gender_custom : "", show_on_profile: f.gender_show };
      case "sexuality": return { sexuality: f.sexuality, sexuality_custom: f.sexuality === "self_describe" ? f.sexuality_custom : "", show_on_profile: f.sexuality_show };
      case "pronouns": return { pronouns: f.pronouns, show_on_profile: f.pronouns_show };
      case "about": return { bio: f.bio.trim() };
      case "teach": return { skills: f.teach.map((name: string) => ({ name })) };
      case "learn": return { skills: f.learn.map((name: string) => ({ name })) };
      case "levels": return { offers: offered.map((name) => ({ name, level: f.levels?.[name]?.level || "intermediate", description: (f.levels?.[name]?.description || "").trim() || null })), wants: f.learn.map((name: string) => ({ name })) };
      case "location": return mode === "online_only" ? { mode: "online_only" } : { mode: "physical", latitude: f.latitude, longitude: f.longitude, location_label: f.location_label, discovery_radius_km: f.discovery_radius_km, share_approx_location: f.share_approx_location };
      case "format": return { exchange_format: f.exchange_format };
      case "availability": return { availability: f.availability, learning_arrangements: f.learning_arrangements.trim() };
      case "requirements": return { requirements: f.requirements.trim(), interests: f.interests };
      case "photo": return { photo_choice: profile?.photo_url ? "uploaded" : "skipped" };
      case "videos": return { acknowledged: true };
      default: return {};
    }
  }, [form, step?.key, mode, offered, profile?.photo_url]);

  /** Client-side checks give instant, friendly feedback; the server re-validates everything. */
  const localError = (): string | null => {
    const f = form;
    switch (step?.key) {
      case "name": return f.display_name.trim().length < 2 ? "Please enter at least 2 characters." : null;
      case "birthdate": return !f.date_of_birth ? "Enter your date of birth." : !f.age_confirmed ? "Please confirm you're 18 or older." : null;
      case "gender": return !f.gender ? "Choose an option (or “Prefer not to say”)." : f.gender === "self_describe" && !f.gender_custom.trim() ? "Tell us how you'd describe it." : null;
      case "pronouns": return !f.pronouns ? "Choose or type your pronouns." : null;
      case "about": return f.bio.trim().length < 10 ? "Write at least 10 characters. A sentence or two is perfect." : null;
      case "teach": return f.teach.length < 1 ? "Add at least one skill you can teach." : null;
      case "learn": return f.learn.length < 1 ? "Add at least one skill you'd like to learn." : null;
      case "location": return !mode ? "Choose how you'd like to be discovered." : mode === "physical" && f.latitude == null ? "Share your location or type your area (or choose online only)." : null;
      case "availability": return f.availability.length < 1 ? "Pick at least one time that suits you." : null;
      case "videos": return videos.length < 1 ? "Upload at least one skill video to finish." : null;
      default: return null;
    }
  };

  const save = async (silent = false): Promise<boolean> => {
    if (!step) return false;
    try { const r = await api<OnboardingProgress | any>("/onboarding/steps", { body: { step: step.key, data: payload } }); if (r?.steps) setProgress((p) => (p ? { ...p, completed_steps: r.completed_steps, steps: r.steps } : r)); else setProgress((p) => p && { ...p, steps: p.steps.map((s) => (s.key === step.key ? { ...s, completed: true } : s)) }); return true; }
    catch (e) { if (!silent) { setErr(errorMessage(e)); setFe(fieldErrors(e)); } return false; }
  };
  const next = async () => {
    const le = localError(); if (le) return setErr(le);
    setBusy(true); const ok = await save(); setBusy(false);
    if (!ok) return;
    if (idx < steps.length - 1) { setIdx(idx + 1); window.scrollTo({ top: 0 }); } else await finish();
  };
  const optionalSkip = async () => { // gender-like optional steps
    setBusy(true);
    const skipPayload: Form = { sexuality: { sexuality: null, sexuality_custom: "", show_on_profile: false } };
    try { await api("/onboarding/steps", { body: { step: step!.key, data: skipPayload[step!.key] ?? {} } }); setIdx(idx + 1); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  const back = async () => { if (idx === 0) return; if (!localError()) await save(true); /* autosave on the way back; ignore failures */ setIdx(idx - 1); setErr(null); setFe({}); };
  const finish = async () => {
    setBusy(true); setErr(null);
    try { await api("/onboarding/complete", { method: "POST", body: {} }); await refresh(); nav("/discover", { replace: true }); }
    catch (e) { if (e instanceof ApiError && e.details.length) { const first = e.details.find((d: any) => d.step); const i = steps.findIndex((s) => s.key === (first as any)?.step); if (i >= 0) setIdx(i); } setErr(errorMessage(e)); }
    finally { setBusy(false); }
  };

  if (loadErr) return <div className="mx-auto max-w-md p-8"><Alert action={<Button variant="ghost" onClick={load}>Retry</Button>}>{loadErr}</Alert></div>;
  if (!progress || !step) return <div className="grid min-h-screen place-items-center"><Spinner label="Getting your profile ready" /></div>;
  const opts = config!.options;
  const last = idx === steps.length - 1;
  const pct = ((idx + (progress.completed_steps.includes(step.key) ? 1 : 0)) / steps.length) * 100;
  const fieldErr = (k: string) => fe[k];

  return (
    <div className="min-h-screen bg-gradient-to-b from-cream to-cream-200">
      <header className="mx-auto flex max-w-xl items-center justify-between px-4 pt-5"><Logo name={config?.app_name} /><span className="text-sm font-bold text-ink-400">Step {idx + 1} of {steps.length}</span></header>
      <div className="mx-auto max-w-xl px-4 pt-4"><ProgressBar value={pct} label="Profile progress" /></div>
      <main className="mx-auto max-w-xl px-4 pb-16 pt-8">
        <h1 ref={headingRef} className="text-3xl font-bold outline-none sm:text-4xl" tabIndex={-1}>{step.title}</h1>
        <div className="mt-6 space-y-5">
          {step.key === "name" && <Field label="Display name" hint="This is what other members see. First name or a nickname is fine." error={fieldErr("display_name")}>{(p) => <Input {...p} autoFocus maxLength={60} value={form.display_name} onChange={(e) => set({ display_name: e.target.value })} />}</Field>}

          {step.key === "birthdate" && <>
            <Field label="Date of birth" hint="We use this to confirm you're an adult. Your birth date is never shown; you can optionally show your age." error={fieldErr("date_of_birth")}>{(p) => <Input {...p} type="date" max={new Date().toISOString().slice(0, 10)} value={form.date_of_birth} onChange={(e) => set({ date_of_birth: e.target.value })} />}</Field>
            <OptionTile multi selected={form.age_confirmed} onClick={() => set({ age_confirmed: !form.age_confirmed })}>I confirm that I am 18 years or older</OptionTile>
          </>}

          {step.key === "gender" && <>
            <div role="radiogroup" aria-label="Gender" className="grid gap-2 sm:grid-cols-2">{opts.genders.map((o) => <OptionTile key={o.value} selected={form.gender === o.value} onClick={() => set({ gender: o.value })}>{o.label}</OptionTile>)}</div>
            {form.gender === "self_describe" && <Field label="In your own words" error={fieldErr("gender_custom")}>{(p) => <Input {...p} maxLength={40} value={form.gender_custom} onChange={(e) => set({ gender_custom: e.target.value })} />}</Field>}
            <Toggle checked={form.gender_show} onChange={(v) => set({ gender_show: v })} label="Show on my public profile" hint="Off by default. Only you see this unless you turn it on." />
          </>}

          {step.key === "sexuality" && <>
            <p className="text-sm text-ink-500">Completely optional. Skip it freely: it's never required to use SkillCircle.</p>
            <div role="radiogroup" aria-label="Sexuality" className="grid gap-2 sm:grid-cols-2">{opts.sexualities.map((o) => <OptionTile key={o.value} selected={form.sexuality === o.value} onClick={() => set({ sexuality: o.value })}>{o.label}</OptionTile>)}</div>
            {form.sexuality === "self_describe" && <Field label="In your own words">{(p) => <Input {...p} maxLength={40} value={form.sexuality_custom} onChange={(e) => set({ sexuality_custom: e.target.value })} />}</Field>}
            <Toggle checked={form.sexuality_show} onChange={(v) => set({ sexuality_show: v })} label="Show on my public profile" hint="Off by default." />
          </>}

          {step.key === "pronouns" && <>
            <div role="radiogroup" aria-label="Pronouns" className="grid gap-2 sm:grid-cols-2">
              {opts.pronouns.map((o) => { const custom = o.value === "custom"; const sel = custom ? pronounCustom : !pronounCustom && form.pronouns === o.value;
                return <OptionTile key={o.value} selected={sel} onClick={() => { if (custom) { setPronounCustom(true); set({ pronouns: "" }); } else { setPronounCustom(false); set({ pronouns: o.value }); } }}>{o.label}</OptionTile>; })}
            </div>
            {pronounCustom && <Field label="Your pronouns" error={fieldErr("pronouns")}>{(p) => <Input {...p} maxLength={30} placeholder="e.g. xe/xem" value={form.pronouns} onChange={(e) => set({ pronouns: e.target.value })} />}</Field>}
            <Toggle checked={form.pronouns_show} onChange={(v) => set({ pronouns_show: v })} label="Show on my public profile" />
          </>}

          {step.key === "about" && <Field label="About me" hint={`${form.bio.trim().length}/500. What are you curious about? What makes a good swap for you?`} error={fieldErr("bio")}>{(p) => <Textarea {...p} rows={6} maxLength={500} value={form.bio} onChange={(e) => set({ bio: e.target.value })} />}</Field>}

          {step.key === "teach" && <><p className="text-ink-500">Anything counts: a craft, a sport, a language, a recipe. You don't need to be a professional.</p><SkillPicker label="Skills you can teach" value={form.teach} onChange={(v) => set({ teach: v })} max={10} /></>}
          {step.key === "learn" && <SkillPicker label="Skills you want to learn" value={form.learn} onChange={(v) => set({ learn: v })} max={10} tone="coral" />}

          {step.key === "levels" && (
            <div className="space-y-4">
              {offered.map((n) => (
                <div key={n} className="card space-y-3 p-4">
                  <p className="font-display text-lg font-bold text-forest-700">{n}</p>
                  <Field label="Experience level">{(p) => <Select {...p} value={form.levels?.[n]?.level || "intermediate"} onChange={(e) => set({ levels: { ...form.levels, [n]: { ...form.levels?.[n], level: e.target.value } } })}>{opts.skill_levels.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>}</Field>
                  <Field label="What could you teach?" optional>{(p) => <Input {...p} maxLength={160} placeholder="e.g. portraits, editing, composition" value={form.levels?.[n]?.description || ""} onChange={(e) => set({ levels: { ...form.levels, [n]: { ...form.levels?.[n], description: e.target.value } } })} />}</Field>
                </div>
              ))}
            </div>
          )}

          {step.key === "location" && <>
            <div role="radiogroup" aria-label="Location choice" className="grid gap-2">
              <OptionTile selected={mode === "physical"} onClick={() => { setMode("physical"); setErr(null); }}>Show me people near me</OptionTile>
              <OptionTile selected={mode === "online_only"} onClick={() => { setMode("online_only"); set({ exchange_format: "online" }); }}>I'd rather not share a location (online swaps only)</OptionTile>
            </div>
            {mode === "physical" && <>
              <LocationPicker value={{ latitude: form.latitude, longitude: form.longitude, location_label: form.location_label, discovery_radius_km: form.discovery_radius_km }} onChange={(v) => set(v)} />
              <Toggle checked={form.share_approx_location} onChange={(v) => set({ share_approx_location: v })} label="Show my approximate distance to others" hint="If off, you can still see people nearby but they won't see how far away you are." />
            </>}
            {mode === "online_only" && <Alert tone="info">No location is stored. You'll be shown to other members as an online-only teacher and learner.</Alert>}
          </>}

          {step.key === "format" && <div role="radiogroup" aria-label="Exchange format" className="grid gap-2">{opts.exchange_formats.map((o) => <OptionTile key={o.value} selected={form.exchange_format === o.value} disabled={mode === "online_only" && o.value !== "online"} onClick={() => set({ exchange_format: o.value })}>{o.label}</OptionTile>)}</div>}

          {step.key === "availability" && <>
            <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Availability">{opts.availability.map((o) => { const on = form.availability.includes(o.value); return <OptionTile multi key={o.value} selected={on} onClick={() => set({ availability: on ? form.availability.filter((x: string) => x !== o.value) : [...form.availability, o.value] })}>{o.label}</OptionTile>; })}</div>
            <Field label="Preferred learning arrangements" optional hint="e.g. short sessions, public places, bring your own gear">{(p) => <Textarea {...p} rows={3} maxLength={300} value={form.learning_arrangements} onChange={(e) => set({ learning_arrangements: e.target.value })} />}</Field>
          </>}

          {step.key === "requirements" && <>
            <Field label="Requirements, accessibility needs or notes" optional hint="Anything a swap partner should know.">{(p) => <Textarea {...p} rows={4} maxLength={500} value={form.requirements} onChange={(e) => set({ requirements: e.target.value })} />}</Field>
            <Field label="Community interests" optional>{() => <TagInput label="Community interests" value={form.interests} onChange={(v) => set({ interests: v })} />}</Field>
          </>}

          {step.key === "photo" && profile && <>
            <PhotoUploader profile={profile} onChange={(p) => setProfile(p)} />
            <div className="card p-4"><h2 className="mb-2 text-lg font-bold">Verification (optional)</h2><VerificationPanel v={profile.verification} onChange={(v) => setProfile({ ...profile, verification: v })} /></div>
          </>}

          {step.key === "videos" && <>
            <p className="text-ink-500">Show us a skill in action: 30 seconds is plenty. It helps people trust the swap. <b>At least one video is required</b> to finish.</p>
            {videos.length > 0 && <ul className="grid gap-4 sm:grid-cols-2">{videos.map((v) => <li key={v.id} className="space-y-2"><VideoPlayer video={v} />
              <button className="text-sm font-bold text-coral-700 underline" onClick={async () => { try { await api(`/profiles/me/videos/${v.id}`, { method: "DELETE" }); setVideos(videos.filter((x) => x.id !== v.id)); } catch (e) { setErr(errorMessage(e)); } }}>Remove</button></li>)}</ul>}
            <VideoUploader offered={offered} onUploaded={(v) => { setVideos((x) => [...x, v]); setErr(null); }} />
          </>}
        </div>

        {err && <div className="mt-5"><Alert>{err}</Alert></div>}
        <div className="mt-8 flex items-center justify-between gap-3">
          <Button variant="ghost" onClick={back} disabled={idx === 0 || busy}>← Back</Button>
          <div className="flex gap-2">
            {step.key === "sexuality" && <Button variant="soft" onClick={optionalSkip} disabled={busy}>Skip</Button>}
            <Button onClick={next} loading={busy} disabled={last && videos.length < 1}>{last ? "Finish & meet the circle" : "Continue"}</Button>
          </div>
        </div>
        <p className="mt-6 text-center text-xs text-ink-400">Your progress is saved automatically. {session?.email && <>Signed in as {session.email}.</>}</p>
      </main>
    </div>
  );
}
