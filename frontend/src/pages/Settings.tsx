import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, errorMessage, fieldErrors } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { OwnProfile } from "../lib/types";
import { PageHeader } from "../components/Layouts";
import VisibilityControls from "../components/VisibilityControls";
import VerificationPanel from "../components/VerificationPanel";
import { Alert, Button, Field, Input, Modal, Spinner, Toggle, useToast } from "../components/ui";

interface Blocked { profile_id: string; display_name: string; blocked_at: string }

export default function Settings() {
  const { config, logout, setSession } = useAuth(); const nav = useNavigate(); const toast = useToast(); const loc = useLocation();
  const [p, setP] = useState<OwnProfile | null>(null); const [blocked, setBlocked] = useState<Blocked[]>([]); const [err, setErr] = useState<string | null>(null);
  const [del, setDel] = useState(false); const [pw, setPw] = useState(""); const [confirm, setConfirm] = useState(""); const [busy, setBusy] = useState(false); const [delErr, setDelErr] = useState<string | null>(null);
  useEffect(() => { Promise.all([api<OwnProfile>("/profiles/me"), api<Blocked[]>("/blocks")]).then(([a, b]) => { setP(a); setBlocked(b); }).catch((e) => setErr(errorMessage(e))); }, []);
  useEffect(() => { if (p && loc.hash) document.getElementById(loc.hash.slice(1))?.scrollIntoView({ behavior: "smooth" }); }, [p, loc.hash]);
  if (err) return <Alert>{err}</Alert>;
  if (!p) return <div className="grid place-items-center py-24"><Spinner label="Loading settings" /></div>;

  const unblock = async (b: Blocked) => { try { await api(`/profiles/${b.profile_id}/block`, { method: "DELETE" }); setBlocked(blocked.filter((x) => x.profile_id !== b.profile_id)); toast("Unblocked."); } catch (e) { toast(errorMessage(e), "error"); } };
  const resetDismissed = async () => { try { await api("/discovery/reset-dismissed", { method: "POST", body: {} }); toast("Hidden profiles will show up again."); } catch (e) { toast(errorMessage(e), "error"); } };
  const remove = async () => {
    setBusy(true); setDelErr(null);
    try { await api("/account", { method: "DELETE", body: { password: pw, confirm } }); setSession(null); await logout().catch(() => undefined); nav("/", { replace: true }); }
    catch (e) { setDelErr(fieldErrors(e).password || errorMessage(e)); setBusy(false); }
  };
  const Card = ({ title, id, children }: { title: string; id?: string; children: React.ReactNode }) => <section id={id} className="card space-y-3 p-6"><h2 className="text-2xl font-bold">{title}</h2>{children}</section>;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Settings & privacy" subtitle={`Signed in as ${p.email}`} />
      <Card title="Visibility"><VisibilityControls prefs={p.preferences} onChange={(pr) => setP({ ...p, preferences: pr })} />
        <Toggle label="Email notifications" hint="Only about messages and safety. Never marketing." checked={p.preferences.email_notifications} onChange={async (v) => { try { setP({ ...p, preferences: await api("/preferences", { method: "PATCH", body: { email_notifications: v } }) }); } catch (e) { toast(errorMessage(e), "error"); } }} /></Card>
      <Card title="Verification"><VerificationPanel v={p.verification} onChange={(v) => setP({ ...p, verification: v })} /></Card>
      <Card title="Blocked people">{blocked.length === 0 ? <p className="text-sm text-ink-500">You haven't blocked anyone.</p> : <ul className="divide-y divide-cream-300">{blocked.map((b) => <li key={b.profile_id} className="flex items-center justify-between py-2"><span>{b.display_name}</span><Button variant="soft" onClick={() => unblock(b)}>Unblock</Button></li>)}</ul>}
        <div className="pt-2"><Button variant="ghost" onClick={resetDismissed}>Show profiles I marked “Not interested” again</Button></div></Card>
      <Card title="Your data">
        <p className="text-sm text-ink-500">We store your profile, skills, messages you sent, and the photos and videos you upload. Videos and photos are never public unless you leave them visible. You can delete individual videos from <b>My videos</b>, or delete everything below. To ask for a copy of your data or for help, use <a className="font-bold underline" href="/help#contact">Help</a>.</p></Card>
      <Card title="Donation" id="donation">
        <p className="text-sm text-ink-500">SkillCircle is free to use: connecting, searching and messaging never require payment. If you'd like to help keep it running, donations are completely optional and separate from your ability to connect and learn.</p>
        {config?.donation_url ? <a href={config.donation_url} target="_blank" rel="noopener noreferrer" className="btn-coral w-fit">Donate (opens in a new tab)</a> : <Alert tone="info">Donations aren't set up yet. The site owner can add a link by setting <code>DONATION_URL</code> on the backend.</Alert>}
      </Card>
      <Card title="Delete my account" id="danger"><p className="text-sm text-ink-500">This permanently deletes your account, profile, skills, videos, photos and sent messages. It can't be undone.</p><Button variant="danger" onClick={() => setDel(true)}>Delete my account…</Button></Card>

      <Modal open={del} onClose={() => setDel(false)} title="Delete your account?" footer={<><Button variant="ghost" onClick={() => setDel(false)}>Cancel</Button><Button variant="danger" loading={busy} disabled={!pw || confirm !== "DELETE"} onClick={remove}>Delete forever</Button></>}>
        <p className="text-sm text-ink-500">Enter your password and type <b>DELETE</b> to confirm.</p>
        <Field label="Password">{(f) => <Input {...f} type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />}</Field>
        <Field label="Type DELETE">{(f) => <Input {...f} value={confirm} onChange={(e) => setConfirm(e.target.value)} />}</Field>{delErr && <Alert>{delErr}</Alert>}
      </Modal>
    </div>
  );
}
