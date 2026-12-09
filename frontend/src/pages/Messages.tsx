import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { ChatMessage, Conversation, MessagesPage } from "../lib/types";
import { Alert, Avatar, Button, EmptyState, Field, Modal, Select, Spinner, Textarea, cx, useToast } from "../components/ui";

const fmtTime = (iso: string) => { const d = new Date(iso); const today = new Date(); return d.toDateString() === today.toDateString() ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString([], { day: "numeric", month: "short" }); };

export default function Messages() {
  const { conversationId } = useParams();
  const [convs, setConvs] = useState<Conversation[] | null>(null); const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => api<Conversation[]>("/conversations").then((c) => { setConvs(c); setErr(null); }).catch((e) => setErr(errorMessage(e))), []);
  useEffect(() => { void load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);

  return (
    <div className="grid gap-4 md:grid-cols-[20rem_1fr] md:h-[calc(100vh-11rem)]">
      <aside className={cx("card flex min-h-0 flex-col overflow-hidden", conversationId && "hidden md:flex")} aria-label="Conversations">
        <h1 className="border-b border-cream-300 px-5 py-4 text-2xl font-bold">Messages</h1>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {err && <div className="p-3"><Alert action={<Button variant="ghost" onClick={load}>Retry</Button>}>{err}</Alert></div>}
          {!convs && !err && <div className="grid place-items-center py-12"><Spinner /></div>}
          {convs?.length === 0 && <div className="p-6 text-center text-sm text-ink-500"><p className="text-3xl" aria-hidden>💬</p><p className="mt-2 font-bold">No conversations yet</p><p>Find someone on <Link to="/discover" className="font-bold text-forest-600 underline">Discover</Link> and say hello.</p></div>}
          <ul>{convs?.map((c) => (
            <li key={c.id}><Link to={`/messages/${c.id}`} aria-current={c.id === conversationId ? "page" : undefined} className={cx("flex items-center gap-3 border-b border-cream-200 px-4 py-3 transition hover:bg-forest-50", c.id === conversationId && "bg-forest-50")}>
              <Avatar src={c.other.photo_url} name={c.other.display_name} size={46} />
              <div className="min-w-0 flex-1"><div className="flex justify-between gap-2"><span className={cx("truncate", c.unread_count ? "font-bold" : "font-medium")}>{c.other.display_name}</span>{c.last_message && <span className="shrink-0 text-xs text-ink-400">{fmtTime(c.last_message.created_at)}</span>}</div>
                <p className={cx("truncate text-sm", c.unread_count ? "font-bold text-ink" : "text-ink-400")}>{c.last_message ? `${c.last_message.sender_is_me ? "You: " : ""}${c.last_message.body}` : "No messages yet"}</p></div>
              {c.unread_count > 0 && <span aria-label={`${c.unread_count} unread`} className="grid h-6 min-w-6 place-items-center rounded-full bg-coral-500 px-1.5 text-xs font-bold text-white">{c.unread_count}</span>}
            </Link></li>))}</ul>
        </div>
      </aside>
      <section className={cx("card flex min-h-[28rem] min-w-0 flex-col overflow-hidden", !conversationId && "hidden md:flex")}>
        {conversationId ? <Thread key={conversationId} id={conversationId} onChanged={load} /> : <div className="grid flex-1 place-items-center p-8"><EmptyState icon="🤝" title="Pick a conversation">Agree on what each of you will teach and learn. No money involved.</EmptyState></div>}
      </section>
    </div>
  );
}

interface Local extends ChatMessage { pending?: boolean; failed?: boolean }

function Thread({ id, onChanged }: { id: string; onChanged: () => void }) {
  const nav = useNavigate(); const toast = useToast(); const { config } = useAuth();
  const [conv, setConv] = useState<Conversation | null>(null); const [msgs, setMsgs] = useState<Local[]>([]); const [loading, setLoading] = useState(true); const [err, setErr] = useState<{ status: number; msg: string } | null>(null);
  const [text, setText] = useState(""); const [sendErr, setSendErr] = useState<string | null>(null); const [modal, setModal] = useState<null | "block" | "report">(null);
  const [reason, setReason] = useState("harassment"); const [details, setDetails] = useState(""); const [busy, setBusy] = useState(false); const [hasBefore, setHasBefore] = useState(false);
  const bottom = useRef<HTMLDivElement>(null); const lastId = useRef(0); const [otherRead, setOtherRead] = useState(0);

  const markRead = useCallback(() => api(`/conversations/${id}/read`, { method: "POST", body: {} }).then(onChanged).catch(() => undefined), [id, onChanged]);
  const loadConv = useCallback(() => api<Conversation>(`/conversations/${id}`).then(setConv), [id]);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [c, page] = await Promise.all([api<Conversation>(`/conversations/${id}`), api<MessagesPage>(`/conversations/${id}/messages`, { query: { limit: 50 } })]);
        if (!live) return; setConv(c); setMsgs(page.items); setHasBefore(page.has_more_before); setOtherRead(page.other_last_read_message_id); lastId.current = page.items.at(-1)?.id ?? 0; setLoading(false);
        void markRead();
      } catch (e: any) { if (live) { setErr({ status: e.status ?? 0, msg: errorMessage(e) }); setLoading(false); } }
    })();
    return () => { live = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Near-real-time updates: short polling for new messages (WebSockets can replace this later).
  useEffect(() => {
    if (loading || err) return;
    const t = setInterval(async () => {
      try {
        const page = await api<MessagesPage>(`/conversations/${id}/messages`, { query: { after_id: lastId.current } });
        setOtherRead(page.other_last_read_message_id);
        if (page.items.length) { lastId.current = page.items.at(-1)!.id; setMsgs((cur) => [...cur.filter((m) => !m.pending), ...page.items.filter((m) => !cur.some((c) => c.id === m.id))]); void markRead(); void loadConv(); }
      } catch { /* transient; next tick retries */ }
    }, 4000);
    return () => clearInterval(t);
  }, [id, loading, err, markRead, loadConv]);

  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);

  const older = async () => { const first = msgs.find((m) => !m.pending)?.id; if (!first) return; const p = await api<MessagesPage>(`/conversations/${id}/messages`, { query: { before_id: first, limit: 50 } }); setMsgs((c) => [...p.items, ...c]); setHasBefore(p.has_more_before); };

  const send = async (body: string, retryTempId?: number) => {
    const b = body.trim(); if (!b) return;
    const tempId = retryTempId ?? -Date.now();
    setSendErr(null);
    setMsgs((cur) => retryTempId ? cur.map((m) => (m.id === tempId ? { ...m, failed: false, pending: true } : m)) : [...cur, { id: tempId, conversation_id: id, sender_is_me: true, body: b, created_at: new Date().toISOString(), pending: true }]);
    if (!retryTempId) setText("");
    try {
      const m = await api<ChatMessage>(`/conversations/${id}/messages`, { body: { body: b } });
      lastId.current = Math.max(lastId.current, m.id);
      setMsgs((cur) => cur.map((x) => (x.id === tempId ? m : x)).filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i)); onChanged();
    } catch (e) {
      setMsgs((cur) => cur.map((x) => (x.id === tempId ? { ...x, pending: false, failed: true } : x))); setSendErr(errorMessage(e)); void loadConv().catch(() => undefined);
    }
  };

  const block = async () => { setBusy(true); try { await api(`/profiles/${conv!.other.profile_id}/block`, { method: "POST", body: {} }); toast("Blocked."); setModal(null); await loadConv(); onChanged(); } catch (e) { toast(errorMessage(e), "error"); } finally { setBusy(false); } };
  const unblock = async () => { try { await api(`/profiles/${conv!.other.profile_id}/block`, { method: "DELETE" }); toast("Unblocked."); await loadConv(); } catch (e) { toast(errorMessage(e), "error"); } };
  const report = async () => { setBusy(true); try { await api(`/profiles/${conv!.other.profile_id}/report`, { body: { reason, details: details.trim() || undefined, conversation_id: id } }); setModal(null); toast("Thanks. We'll review your report."); } catch (e) { toast(errorMessage(e), "error"); } finally { setBusy(false); } };

  if (loading) return <div className="grid flex-1 place-items-center"><Spinner label="Loading conversation" /></div>;
  if (err || !conv) return <div className="p-6"><Alert title="Couldn't open this conversation" action={<Button variant="ghost" onClick={() => nav("/messages")}>Back</Button>}>{err?.status === 404 ? "It doesn't exist, or you aren't part of it." : err?.msg}</Alert></div>;

  return (
    <>
      <header className="flex items-center gap-3 border-b border-cream-300 px-4 py-3">
        <Link to="/messages" className="btn-ghost !px-3 md:hidden" aria-label="Back to conversations">←</Link>
        <Avatar src={conv.other.photo_url} name={conv.other.display_name} size={42} />
        <div className="min-w-0 flex-1"><Link to={`/profiles/${conv.other.profile_id}`} className="block truncate font-display text-lg font-bold text-forest-700 hover:underline">{conv.other.display_name}</Link><span className="text-xs text-ink-400">View profile</span></div>
        <details className="relative"><summary className="btn-ghost cursor-pointer list-none !px-3" aria-label="Conversation options">⋮</summary>
          <div className="card absolute right-0 z-10 mt-1 w-48 p-2 text-sm"><button className="block w-full rounded-xl px-3 py-2 text-left hover:bg-forest-50" onClick={() => setModal("report")}>Report</button>
            {conv.blocked_by_me ? <button className="block w-full rounded-xl px-3 py-2 text-left hover:bg-forest-50" onClick={unblock}>Unblock</button> : <button className="block w-full rounded-xl px-3 py-2 text-left font-bold text-coral-700 hover:bg-coral-50" onClick={() => setModal("block")}>Block</button>}</div></details>
      </header>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-cream-100/50 px-4 py-4" role="log" aria-live="polite" aria-label="Messages">
        {hasBefore && <div className="text-center"><Button variant="ghost" onClick={older}>Load earlier messages</Button></div>}
        {msgs.length === 0 && <p className="py-10 text-center text-sm text-ink-400">Say hello and suggest a swap. 👋</p>}
        {msgs.map((m) => (
          <div key={m.id} className={cx("flex", m.sender_is_me ? "justify-end" : "justify-start")}>
            <div className={cx("max-w-[80%] whitespace-pre-wrap break-words rounded-3xl px-4 py-2.5 text-[15px]", m.sender_is_me ? "rounded-br-lg bg-forest-600 text-white" : "rounded-bl-lg bg-white shadow-card", m.failed && "!bg-red-700")}>
              {m.body}
              <div className={cx("mt-1 flex items-center justify-end gap-2 text-[11px]", m.sender_is_me ? "text-forest-100" : "text-ink-400")}>
                {m.failed ? <button className="font-bold underline" onClick={() => send(m.body, m.id)}>Failed. Tap to retry</button> : m.pending ? "Sending…" : <>{fmtTime(m.created_at)}{m.sender_is_me && m.id <= otherRead && " · Seen"}</>}
              </div>
            </div>
          </div>))}
        <div ref={bottom} />
      </div>
      {conv.can_send ? (
        <form className="space-y-2 border-t border-cream-300 p-3" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
          {sendErr && <Alert>{sendErr}</Alert>}
          <div className="flex items-end gap-2">
            <label htmlFor="composer" className="sr-only">Write a message</label>
            <textarea id="composer" rows={1} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(text); } }} placeholder="Suggest what you'll each teach and learn…" className="input max-h-32 min-h-[3rem] flex-1 !rounded-3xl" />
            <Button type="submit" disabled={!text.trim()}>Send</Button>
          </div>
          <p className="px-1 text-[11px] text-ink-400">Keep it kind. Never share your address or money details. <Link to="/community-guidelines" className="underline">Guidelines</Link></p>
        </form>
      ) : <div className="border-t border-cream-300 p-4"><Alert tone="warn">{conv.blocked_by_me ? <>You blocked this person. <button className="font-bold underline" onClick={unblock}>Unblock</button> to message again.</> : "You can't send messages in this conversation."}</Alert></div>}

      <Modal open={modal === "block"} onClose={() => setModal(null)} title={`Block ${conv.other.display_name}?`} footer={<><Button variant="ghost" onClick={() => setModal(null)}>Cancel</Button><Button variant="danger" loading={busy} onClick={block}>Block</Button></>}><p className="text-sm text-ink-500">Neither of you will be able to send new messages, and you'll disappear from each other's discovery.</p></Modal>
      <Modal open={modal === "report"} onClose={() => setModal(null)} title="Report this conversation" footer={<><Button variant="ghost" onClick={() => setModal(null)}>Cancel</Button><Button loading={busy} onClick={report}>Send report</Button></>}>
        <Field label="What's the problem?">{(f) => <Select {...f} value={reason} onChange={(e) => setReason(e.target.value)}>{config?.options.report_reasons.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>}</Field>
        <Field label="Details" optional>{(f) => <Textarea {...f} rows={4} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />}</Field>
      </Modal>
    </>
  );
}
