import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { Conversation, PublicProfile } from "../lib/types";
import MapView from "../components/MapView";
import { VideoPlayer } from "../components/Media";
import { AVAIL_LABEL, FORMAT_LABEL, VerifiedBadge } from "../components/ProfileCard";
import { Alert, Avatar, Button, Chip, Field, Modal, Select, Spinner, Textarea, useToast } from "../components/ui";

export function SkillList({ items, tone }: { items: PublicProfile["offers"]; tone: "green" | "coral" }) {
  if (!items.length) return <p className="text-sm text-ink-400">Nothing listed yet.</p>;
  return <ul className="space-y-2">{items.map((o) => <li key={o.skill.id} className="flex flex-wrap items-center gap-2"><Chip tone={tone} className="!text-sm !px-3 !py-1">{o.skill.name}</Chip>{o.level && <span className="text-xs font-bold capitalize text-ink-400">{o.level}</span>}{o.description && <span className="text-sm text-ink-500">· {o.description}</span>}</li>)}</ul>;
}

export default function ProfileView() {
  const { id } = useParams(); const nav = useNavigate(); const toast = useToast(); const { config } = useAuth();
  const [p, setP] = useState<PublicProfile | null>(null); const [err, setErr] = useState<{ status: number; msg: string } | null>(null);
  const [modal, setModal] = useState<null | "message" | "block" | "report">(null);
  const [msg, setMsg] = useState(""); const [reason, setReason] = useState("harassment"); const [details, setDetails] = useState(""); const [busy, setBusy] = useState(false); const [mErr, setMErr] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    setP(null); setErr(null);
    api<PublicProfile>(`/profiles/${id}`).then(setP).catch((e) => setErr({ status: e.status ?? 0, msg: errorMessage(e) }));
  }, [id]);

  if (err) return <div className="mx-auto max-w-lg py-12"><Alert title={err.status === 404 ? "Profile not found" : "Couldn't load this profile"} action={<Link to="/discover" className="btn-soft">Back to discover</Link>}>{err.status === 404 ? "It may have been removed, or you may no longer be connected." : err.msg}</Alert></div>;
  if (!p) return <div className="grid place-items-center py-24"><Spinner label="Loading profile" /></div>;

  const openMessage = () => { setMsg(`Hi ${p.display_name.split(" ")[0]}! I'd love to swap skills. ${p.match.you_teach_them[0] ? `I can teach ${p.match.you_teach_them[0]}` : "I can share what I know"}${p.match.they_teach_you[0] ? ` and I'd love to learn ${p.match.they_teach_you[0]} from you` : ""}. What would work for you?`); setMErr(null); setModal("message"); };
  const send = async () => {
    setBusy(true); setMErr(null);
    try { const c = await api<Conversation>("/conversations", { body: { profile_id: p.id, message: msg.trim() || undefined } }); nav(`/messages/${c.id}`); }
    catch (e) { setMErr(errorMessage(e)); setBusy(false); }
  };
  const dismiss = async () => { try { await api(`/profiles/${p.id}/dismiss`, { method: "POST", body: {} }); toast(`${p.display_name} won't appear in your feed.`, "info"); nav("/discover"); } catch (e) { toast(errorMessage(e), "error"); } };
  const block = async () => { setBusy(true); try { await api(`/profiles/${p.id}/block`, { method: "POST", body: {} }); toast(`${p.display_name} was blocked.`, "info"); nav("/discover"); } catch (e) { setMErr(errorMessage(e)); setBusy(false); } };
  const report = async () => { setBusy(true); setMErr(null); try { await api(`/profiles/${p.id}/report`, { body: { reason, details: details.trim() || undefined } }); setModal(null); toast("Thanks. Our team will review your report."); } catch (e) { setMErr(errorMessage(e)); } finally { setBusy(false); } };

  return (
    <div className="space-y-6">
      <Link to="/discover" className="text-sm font-bold text-forest-600 underline">← Back to discover</Link>
      <header className="card flex flex-col gap-6 p-6 sm:flex-row sm:items-center sm:p-8">
        <Avatar src={p.photo_preview_url} name={p.display_name} size={128} />
        <div className="flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-3xl font-bold sm:text-4xl">{p.display_name}</h1><VerifiedBadge v={p.verification} />{p.is_demo && <Chip title="A fictional account created for demo purposes">Demo account</Chip>}</div>
          <p className="text-ink-500">{[p.pronouns, p.age ? `${p.age}` : null, p.gender, p.sexuality].filter(Boolean).join(" · ")}</p>
          <div className="flex flex-wrap gap-2">
            {p.match.label && <Chip tone={p.match.reciprocal ? "coral" : "lavender"}>{p.match.reciprocal ? "⇄ " : ""}{p.match.label}</Chip>}
            <Chip>{FORMAT_LABEL[p.exchange_format]}</Chip>{p.distance_label && <Chip>{p.distance_label}</Chip>}
          </div>
          {p.match.reasons.length > 0 && <ul className="text-sm text-forest-700">{p.match.reasons.map((r) => <li key={r}>• {r}</li>)}</ul>}
        </div>
        <div className="flex flex-col gap-2 sm:min-w-[11rem]">
          <Button onClick={openMessage} className="py-3 text-base">Send Message</Button>
          <Button variant="outline" onClick={dismiss}>Not Interested</Button>
          <div className="relative text-center">
            <button type="button" onClick={() => setMenu((m) => !m)} aria-expanded={menu} className="text-sm font-bold text-ink-400 underline">More: report or block</button>
            {menu && <div className="card absolute left-0 right-0 z-10 mt-2 p-2 text-sm"><button className="block w-full rounded-xl px-3 py-2 text-left hover:bg-forest-50" onClick={() => { setMenu(false); setMErr(null); setModal("report"); }}>Report this profile</button><button className="block w-full rounded-xl px-3 py-2 text-left font-bold text-coral-700 hover:bg-coral-50" onClick={() => { setMenu(false); setMErr(null); setModal("block"); }}>Block {p.display_name}</button></div>}
          </div>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <div className="space-y-6">
          <section className="card p-6"><h2 className="mb-2 text-2xl font-bold">About me</h2><p className="whitespace-pre-line text-ink-500">{p.bio || "Nothing here yet."}</p>
            {p.interests.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{p.interests.map((i) => <Chip key={i} tone="lavender">{i}</Chip>)}</div>}</section>
          <section className="card p-6" aria-labelledby="vids"><h2 id="vids" className="mb-3 text-2xl font-bold">Skill videos</h2>
            {p.videos.length ? <div className="grid gap-4 sm:grid-cols-2">{p.videos.map((v) => <VideoPlayer key={v.id} video={v} />)}</div> : <p className="text-sm text-ink-400">No public videos.</p>}</section>
        </div>
        <div className="space-y-6">
          <section className="card space-y-3 p-6"><h2 className="text-2xl font-bold">Can teach</h2><SkillList items={p.offers} tone="green" /></section>
          <section className="card space-y-3 p-6"><h2 className="text-2xl font-bold">Wants to learn</h2><SkillList items={p.wants} tone="coral" /></section>
          <section className="card space-y-3 p-6"><h2 className="text-2xl font-bold">Logistics</h2>
            <dl className="space-y-2 text-sm"><div><dt className="font-bold text-forest-700">Exchange format</dt><dd>{FORMAT_LABEL[p.exchange_format]}</dd></div>
              <div><dt className="font-bold text-forest-700">Availability</dt><dd>{p.availability.map((a) => AVAIL_LABEL[a] || a).join(", ") || "Not set"}</dd></div>
              {p.learning_arrangements && <div><dt className="font-bold text-forest-700">Preferred arrangements</dt><dd>{p.learning_arrangements}</dd></div>}
              {p.requirements && <div><dt className="font-bold text-forest-700">Requirements & notes</dt><dd>{p.requirements}</dd></div>}</dl>
            {p.approx_location ? (<><MapView center={{ lat: p.approx_location.latitude, lng: p.approx_location.longitude }} radiusKm={3} height={200} showCenter />
              <p className="text-xs text-ink-400">{p.location_label ? `${p.location_label} · ` : ""}{p.distance_label}. {p.approx_location.note}</p></>) : <p className="text-xs text-ink-400">{p.exchange_format === "online" ? "Online only: no location shared." : "Location not shared."}</p>}
          </section>
        </div>
      </div>

      <Modal open={modal === "message"} onClose={() => setModal(null)} title={`Message ${p.display_name}`} footer={<><Button variant="ghost" onClick={() => setModal(null)}>Cancel</Button><Button loading={busy} onClick={send}>Send message</Button></>}>
        <p className="text-sm text-ink-500">Say what you'd teach and what you'd like to learn. Swaps work best when both people agree what each will share. No money needed.</p>
        <Field label="Your message">{(f) => <Textarea {...f} rows={6} maxLength={2000} value={msg} onChange={(e) => setMsg(e.target.value)} />}</Field>
        {mErr && <Alert>{mErr}</Alert>}
      </Modal>
      <Modal open={modal === "block"} onClose={() => setModal(null)} title={`Block ${p.display_name}?`} footer={<><Button variant="ghost" onClick={() => setModal(null)}>Cancel</Button><Button variant="danger" loading={busy} onClick={block}>Block</Button></>}>
        <p className="text-sm text-ink-500">They won't be able to message you, and you won't see each other in discovery. You can unblock them any time in Settings.</p>{mErr && <Alert>{mErr}</Alert>}
      </Modal>
      <Modal open={modal === "report"} onClose={() => setModal(null)} title="Report this profile" footer={<><Button variant="ghost" onClick={() => setModal(null)}>Cancel</Button><Button loading={busy} onClick={report}>Send report</Button></>}>
        <Field label="What's the problem?">{(f) => <Select {...f} value={reason} onChange={(e) => setReason(e.target.value)}>{config?.options.report_reasons.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>}</Field>
        <Field label="Details" optional>{(f) => <Textarea {...f} rows={4} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />}</Field>{mErr && <Alert>{mErr}</Alert>}
      </Modal>
    </div>
  );
}
