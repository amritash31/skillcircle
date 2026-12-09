import { useEffect, useRef, useState } from "react";
import { ApiError, api, errorMessage, upload } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { OwnProfile, Video } from "../lib/types";
import { Alert, Button, Field, ProgressBar, Textarea, cx } from "./ui";

export function VideoPlayer({ video, className }: { video: Video; className?: string }) {
  return (
    <figure className={cx("overflow-hidden rounded-2xl bg-ink", className)}>
      <video controls preload="metadata" playsInline poster={video.poster_url} className="aspect-video w-full bg-black" aria-label={video.caption || "Skill video"}>
        <source src={video.url} type={video.content_type} />
        Your browser can't play this video format.
      </video>
      {(video.caption || video.skills.length > 0) && (
        <figcaption className="space-y-1 bg-cream-50 p-3 text-sm">
          {video.caption && <p>{video.caption}</p>}
          {video.skills.length > 0 && <p className="text-xs font-bold text-forest-600">{video.skills.map((s) => s.name).join(" · ")}</p>}
        </figcaption>
      )}
    </figure>
  );
}

export const VIDEO_WARNING = "Videos can show your face, your home, street signs and other personal details. Film somewhere neutral, avoid showing your address or other people, and remember you can delete a video or make it private at any time.";

/** Pick a video, link it to skills, add a caption, upload with progress. Server re-validates everything. */
export function VideoUploader({ offered, onUploaded, compact }: { offered: string[]; onUploaded: (v: Video) => void; compact?: boolean }) {
  const { config } = useAuth();
  const limits = config?.limits;
  const [file, setFile] = useState<File | null>(null); const [caption, setCaption] = useState(""); const [skills, setSkills] = useState<string[]>(offered.slice(0, 1));
  const [pct, setPct] = useState(0); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [dur, setDur] = useState<number | null>(null);
  const ctl = useRef<AbortController | null>(null); const input = useRef<HTMLInputElement>(null);
  const [consent, setConsent] = useState(false);
  useEffect(() => { setSkills((s) => (s.length ? s.filter((x) => offered.includes(x)) : offered.slice(0, 1))); }, [offered.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (f: File | null) => {
    setErr(null); setDur(null); setFile(null);
    if (!f) return;
    const ext = f.name.split(".").pop()?.toLowerCase() || "";
    if (limits && !limits.video_formats.includes(ext)) return setErr(`That file type isn't supported. Use ${limits.video_formats.join(", ").toUpperCase()}.`);
    if (limits && f.size > limits.max_video_mb * 1024 * 1024) return setErr(`That video is ${(f.size / 1048576).toFixed(0)} MB. The limit is ${limits.max_video_mb} MB.`);
    const url = URL.createObjectURL(f); const v = document.createElement("video"); v.preload = "metadata";
    v.onloadedmetadata = () => { URL.revokeObjectURL(url); if (limits && v.duration > limits.max_video_seconds) setErr(`That video is ${Math.round(v.duration)}s long. The limit is ${limits.max_video_seconds}s.`); else { setDur(v.duration); setFile(f); } };
    v.onerror = () => { URL.revokeObjectURL(url); setFile(f); }; // can't preview here; let the server decide
    v.src = url;
  };
  const go = async () => {
    if (!file) return;
    setBusy(true); setErr(null); setPct(0); ctl.current = new AbortController();
    const fd = new FormData(); fd.append("file", file); fd.append("skills", skills.join(",")); if (caption.trim()) fd.append("caption", caption.trim());
    try { const v = await upload<Video>("/profiles/me/videos", fd, setPct, ctl.current.signal); setFile(null); setCaption(""); setPct(0); if (input.current) input.current.value = ""; onUploaded(v); }
    catch (e) { if (!(e instanceof ApiError && e.code === "aborted")) setErr(errorMessage(e)); setPct(0); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      <Alert tone="warn" title="Before you upload">{VIDEO_WARNING}</Alert>
      <div>
        <label htmlFor="vfile" className="block text-sm font-bold text-forest-700">Choose a video</label>
        <input id="vfile" ref={input} type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" disabled={busy} onChange={(e) => pick(e.target.files?.[0] ?? null)}
          className="mt-1.5 block w-full rounded-2xl border-2 border-dashed border-forest-200 bg-white p-4 text-sm file:mr-4 file:rounded-full file:border-0 file:bg-forest-600 file:px-4 file:py-2 file:font-bold file:text-white" />
        {limits && <p className="mt-1 text-xs text-ink-400">{limits.video_formats.join(", ").toUpperCase()} · up to {limits.max_video_seconds}s · up to {limits.max_video_mb} MB. Stored as uploaded: we don't transcode or moderate videos.</p>}
      </div>
      {file && (
        <div className="space-y-4">
          <p className="text-sm text-ink-500">Selected: <b>{file.name}</b> ({(file.size / 1048576).toFixed(1)} MB{dur ? `, ${Math.round(dur)}s` : ""})</p>
          <fieldset>
            <legend className="text-sm font-bold text-forest-700">Which skills does it show?</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {offered.length === 0 && <p className="text-sm text-ink-400">Add skills you can teach first.</p>}
              {offered.map((s) => { const on = skills.includes(s); return <button key={s} type="button" aria-pressed={on} onClick={() => setSkills(on ? skills.filter((x) => x !== s) : [...skills, s])} className={cx("chip !text-sm !px-3 !py-1.5 border-2", on ? "border-forest-600 bg-forest-50 text-forest-700" : "border-cream-300 bg-white text-ink-500")}>{s}</button>; })}
            </div>
          </fieldset>
          <Field label="Caption" optional hint="A sentence about what you're showing.">{(p) => <Textarea {...p} rows={2} maxLength={300} value={caption} onChange={(e) => setCaption(e.target.value)} />}</Field>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 h-4 w-4 accent-forest-600" /><span>I understand this video may show personal information and I'm happy to share it with other members.</span></label>
          {busy ? (
            <div className="space-y-2"><ProgressBar value={pct} label="Upload progress" /><div className="flex items-center justify-between text-sm"><span>{pct < 100 ? `Uploading… ${pct}%` : "Processing…"}</span><button type="button" onClick={() => ctl.current?.abort()} className="font-bold text-coral-700 underline">Cancel</button></div></div>
          ) : <Button type="button" disabled={!consent || skills.length === 0} onClick={go}>Upload video</Button>}
          {!compact && skills.length === 0 && offered.length > 0 && <p className="text-xs text-coral-700">Pick at least one skill.</p>}
        </div>
      )}
      {err && <Alert action={file ? <Button variant="ghost" onClick={go}>Try again</Button> : undefined}>{err}</Alert>}
    </div>
  );
}

export function PhotoUploader({ profile, onChange }: { profile: Pick<OwnProfile, "photo_url" | "photo_preview_url">; onChange: (p: OwnProfile) => void }) {
  const { config, refresh } = useAuth();
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [pct, setPct] = useState(0);
  const send = async (f: File | null) => {
    if (!f) return; setErr(null);
    if (config && f.size > config.limits.max_image_mb * 1048576) return setErr(`Photos can be up to ${config.limits.max_image_mb} MB.`);
    setBusy(true); const fd = new FormData(); fd.append("file", f);
    try { onChange(await upload<OwnProfile>("/profiles/me/photo", fd, setPct)); await refresh(); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  const remove = async () => { setBusy(true); try { onChange(await api<OwnProfile>("/profiles/me/photo", { method: "DELETE" })); await refresh(); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); } };
  const src = profile.photo_preview_url || profile.photo_url;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        <div className="grid h-28 w-28 shrink-0 place-items-center overflow-hidden rounded-full bg-cream-200 text-4xl">{src ? <img src={src} alt="Your profile photo" className="h-full w-full object-cover" /> : <span aria-hidden>🙂</span>}</div>
        <div className="space-y-2">
          <label className="btn-soft cursor-pointer">{busy ? `Uploading ${pct}%…` : src ? "Replace photo" : "Choose a photo"}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(e) => { void send(e.target.files?.[0] ?? null); e.target.value = ""; }} /></label>
          {src && <button type="button" onClick={remove} disabled={busy} className="block text-sm font-bold text-coral-700 underline">Remove photo</button>}
        </div>
      </div>
      {err && <Alert>{err}</Alert>}
      <p className="text-xs text-ink-400">JPG, PNG or WebP. A photo is optional and doesn't prove who you are.</p>
    </div>
  );
}
