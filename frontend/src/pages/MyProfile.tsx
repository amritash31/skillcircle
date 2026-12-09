import { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api, errorMessage } from "../lib/api";
import type { OwnProfile, Video } from "../lib/types";
import { PageHeader } from "../components/Layouts";
import { VideoPlayer, VideoUploader } from "../components/Media";
import { AVAIL_LABEL, FORMAT_LABEL } from "../components/ProfileCard";
import { SkillList } from "./ProfileView";
import { Alert, Avatar, Button, Chip, Field, Modal, Spinner, Textarea, useToast } from "../components/ui";

export default function MyProfile() {
  const [p, setP] = useState<OwnProfile | null>(null); const [err, setErr] = useState<string | null>(null);
  const toast = useToast(); const loc = useLocation();
  const [adding, setAdding] = useState(false); const [editing, setEditing] = useState<Video | null>(null); const [cap, setCap] = useState(""); const [del, setDel] = useState<Video | null>(null); const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<OwnProfile>("/profiles/me").then(setP).catch((e) => setErr(errorMessage(e))), []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (p && loc.hash) document.getElementById(loc.hash.slice(1))?.scrollIntoView({ behavior: "smooth" }); }, [p, loc.hash]);

  if (err) return <Alert action={<Button variant="ghost" onClick={load}>Retry</Button>}>{err}</Alert>;
  if (!p) return <div className="grid place-items-center py-24"><Spinner label="Loading your profile" /></div>;

  const patchVideo = async (v: Video, body: object, msg: string) => { try { const nv = await api<Video>(`/profiles/me/videos/${v.id}`, { method: "PATCH", body }); setP({ ...p, videos: p.videos.map((x) => (x.id === v.id ? nv : x)) }); toast(msg); return true; } catch (e) { toast(errorMessage(e), "error"); return false; } };
  const remove = async () => { if (!del) return; setBusy(true); try { await api(`/profiles/me/videos/${del.id}`, { method: "DELETE" }); setP({ ...p, videos: p.videos.filter((x) => x.id !== del.id) }); toast("Video deleted."); setDel(null); } catch (e) { toast(errorMessage(e), "error"); setDel(null); } finally { setBusy(false); } };

  return (
    <div className="space-y-6">
      <PageHeader title="My profile" subtitle="This is how others see you (based on your visibility settings)." actions={<div className="flex gap-2"><Link to="/edit-profile" className="btn-primary">Edit profile</Link><Link to="/settings" className="btn-soft">Privacy & settings</Link></div>} />
      <header className="card flex flex-col gap-6 p-6 sm:flex-row sm:items-center sm:p-8">
        <Avatar src={p.photo_preview_url} name={p.display_name} size={112} />
        <div className="space-y-2"><h2 className="text-3xl font-bold">{p.display_name}</h2><p className="text-ink-500">{[p.pronouns, p.location_label].filter(Boolean).join(" · ")}</p>
          <div className="flex flex-wrap gap-2"><Chip>{FORMAT_LABEL[p.exchange_format]}</Chip><Chip tone={p.verification.status === "verified" ? "green" : "neutral"}>{p.verification.status === "verified" ? "✓ Verified" + (p.verification.is_simulated ? " (demo)" : "") : `Verification: ${p.verification.status}`}</Chip></div></div>
      </header>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-6"><h2 className="mb-2 text-2xl font-bold">About me</h2><p className="whitespace-pre-line text-ink-500">{p.bio}</p>{p.interests.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{p.interests.map((i) => <Chip key={i} tone="lavender">{i}</Chip>)}</div>}</section>
        <section className="card space-y-2 p-6 text-sm"><h2 className="mb-2 text-2xl font-bold">Logistics</h2><p><b className="text-forest-700">Availability:</b> {p.availability.map((a) => AVAIL_LABEL[a] || a).join(", ")}</p>{p.learning_arrangements && <p><b className="text-forest-700">Arrangements:</b> {p.learning_arrangements}</p>}{p.requirements && <p><b className="text-forest-700">Notes:</b> {p.requirements}</p>}<p><b className="text-forest-700">Discovery radius:</b> {p.has_location ? `${p.discovery_radius_km} km` : "Not sharing a location"}</p></section>
        <section className="card space-y-3 p-6"><h2 className="text-2xl font-bold">Can teach</h2><SkillList items={p.offers} tone="green" /></section>
        <section className="card space-y-3 p-6"><h2 className="text-2xl font-bold">Wants to learn</h2><SkillList items={p.wants} tone="coral" /></section>
      </div>

      <section id="videos" className="card p-6" aria-labelledby="my-vids">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 id="my-vids" className="text-2xl font-bold">My videos</h2><Button variant="soft" onClick={() => setAdding((a) => !a)}>{adding ? "Close" : "+ Add a video"}</Button></div>
        {adding && <div className="mb-6 rounded-2xl bg-cream-200 p-4"><VideoUploader offered={p.offers.map((o) => o.skill.name)} onUploaded={(v) => { setP({ ...p, videos: [...p.videos, v] }); setAdding(false); toast("Video added."); }} /></div>}
        <ul className="grid gap-5 sm:grid-cols-2">{p.videos.map((v) => (
          <li key={v.id} className="space-y-2"><VideoPlayer video={v} />
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Chip tone={v.visibility === "public" ? "green" : "neutral"}>{v.visibility === "public" ? "Public" : "Private (only you)"}</Chip>
              <button className="font-bold text-forest-600 underline" onClick={() => patchVideo(v, { visibility: v.visibility === "public" ? "private" : "public" }, "Visibility updated.")}>Make {v.visibility === "public" ? "private" : "public"}</button>
              <button className="font-bold text-forest-600 underline" onClick={() => { setEditing(v); setCap(v.caption ?? ""); }}>Edit caption</button>
              <button className="font-bold text-coral-700 underline" onClick={() => setDel(v)}>Delete</button></div></li>))}</ul>
        {p.videos.length === 1 && <p className="mt-3 text-xs text-ink-400">Every profile needs at least one skill video. To replace it, add a new one first, then delete the old one.</p>}
      </section>

      <Modal open={!!editing} onClose={() => setEditing(null)} title="Edit caption" footer={<><Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button><Button onClick={async () => { if (editing && (await patchVideo(editing, { caption: cap.trim() || null }, "Caption saved."))) setEditing(null); }}>Save</Button></>}>
        <Field label="Caption">{(f) => <Textarea {...f} rows={3} maxLength={300} value={cap} onChange={(e) => setCap(e.target.value)} />}</Field></Modal>
      <Modal open={!!del} onClose={() => setDel(null)} title="Delete this video?" footer={<><Button variant="ghost" onClick={() => setDel(null)}>Keep it</Button><Button variant="danger" loading={busy} onClick={remove}>Delete permanently</Button></>}>
        <p className="text-sm text-ink-500">The file is removed from our storage. {p.videos.length <= 1 && <b>This is your only video, so we'll ask you to add another first.</b>}</p></Modal>
    </div>
  );
}
