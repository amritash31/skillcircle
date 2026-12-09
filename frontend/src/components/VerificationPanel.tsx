import { useState } from "react";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { Verification } from "../lib/types";
import { Alert, Button, Chip } from "./ui";

const LABEL = { unverified: "Unverified", pending: "Pending", verified: "Verified", failed: "Failed" } as const;
const TONE = { unverified: "neutral", pending: "lavender", verified: "green", failed: "coral" } as const;

export default function VerificationPanel({ v, onChange }: { v: Verification; onChange: (v: Verification) => void }) {
  const { config } = useAuth();
  const [consent, setConsent] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const call = async (path: string, body: unknown) => { setBusy(true); setErr(null); try { onChange(await api<Verification>(path, { body })); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); } };
  const simulated = config?.verification_is_simulated;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2"><span className="font-bold">Verification status:</span><Chip tone={TONE[v.status]}>{LABEL[v.status]}</Chip>{v.is_simulated && <Chip>Simulated</Chip>}</div>
      {simulated && <Alert tone="info" title="Demo verification">This site is in demo mode: no real identity check happens and no documents or biometrics are collected. A real provider can be plugged in later (see the README). A profile photo alone never proves who someone is.</Alert>}
      <details className="rounded-2xl bg-cream-200 p-3 text-sm"><summary className="cursor-pointer font-bold">What data is collected, and why?</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-500"><li>Only your consent and the result (status and date) are stored.</li><li>With a real provider, a short selfie or ID check would be handled by that provider; we would store only the outcome.</li><li>Nothing about verification is shown publicly except the badge.</li><li>You can ask us to remove verification data any time from Settings → Delete my account, or via Help.</li></ul></details>
      {v.status === "unverified" || v.status === "failed" ? (
        <>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 accent-forest-600" checked={consent} onChange={(e) => setConsent(e.target.checked)} /><span>I consent to SkillCircle starting a verification request for my profile.</span></label>
          <Button variant="outline" disabled={!consent} loading={busy} onClick={() => call("/profiles/me/verification", { consent: true })}>{v.status === "failed" ? "Try again" : "Request verification"}</Button>
        </>
      ) : v.status === "pending" && v.can_simulate_result ? (
        <div className="flex flex-wrap items-center gap-2"><span className="text-sm text-ink-500">Demo only:</span><Button variant="soft" loading={busy} onClick={() => call("/profiles/me/verification/demo-resolve", { outcome: "verified" })}>Simulate “verified”</Button><Button variant="ghost" loading={busy} onClick={() => call("/profiles/me/verification/demo-resolve", { outcome: "failed" })}>Simulate “failed”</Button></div>
      ) : v.status === "pending" ? <p className="text-sm text-ink-500">Your request is being reviewed.</p> : null}
      {err && <Alert>{err}</Alert>}
    </div>
  );
}
