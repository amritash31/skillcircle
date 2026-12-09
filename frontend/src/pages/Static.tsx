import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Alert, Button, Field, Input, Select, Textarea } from "../components/ui";

function Doc({ title, lead, children }: { title: string; lead?: string; children: React.ReactNode }) {
  return <article className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6"><header><h1 className="text-4xl font-bold sm:text-5xl">{title}</h1>{lead && <p className="mt-3 text-lg text-ink-500">{lead}</p>}</header><div className="card space-y-5 p-6 sm:p-8 [&_h2]:mt-2 [&_h2]:text-2xl [&_h2]:font-bold [&_li]:ml-5 [&_li]:list-disc [&_p]:text-ink-500 [&_ul]:space-y-1.5 [&_ul]:text-ink-500 [&_a]:font-bold [&_a]:text-forest-600 [&_a]:underline">{children}</div></article>;
}

export function About() {
  return (
    <Doc title="About us" lead="Everyone has something to teach and something to learn.">
      <h2>Why SkillCircle exists</h2>
      <p>SkillCircle is built on a simple, community-first idea: bartering, an exchange that doesn't involve money, can help emerging artists and creative people find others like them. A photographer who wants a tattoo can meet a tattoo artist who needs a portfolio. Someone who skates can swap lessons with someone who plays guitar.</p>
      <h2>What we believe</h2>
      <ul><li>Skills are worth sharing, whatever your level.</li><li>Connecting and messaging should never sit behind a paywall.</li><li>You decide the terms of every swap: what, where, and when.</li><li>Safety and privacy are part of the design, not an afterthought.</li></ul>
      <h2>Who's behind it</h2><p>This is an early, community-run project. Tell us what would make it better on the <Link to="/feedback">feedback page</Link>.</p>
    </Doc>
  );
}

const FAQ: [string, string][] = [
  ["Do I have to pay to use SkillCircle?", "No. Searching, matching and messaging are free. Any donation feature is optional and separate from connecting."],
  ["Why do I need to upload a skill video?", "A short video helps people see what you can teach and builds trust. It's required once, to finish your profile. You can add more, make videos private, or delete them."],
  ["Who can see my location?", "Other members only see an approximate distance such as “about 3 km away”, never your address or exact coordinates. You can also be online-only and share no location."],
  ["Is the “Verified” badge a guarantee?", "In this demo build verification is simulated and clearly labelled. A profile photo alone never proves identity. Always use judgement and meet in public places."],
  ["How do I report someone?", "Open their profile or conversation and choose Report or Block. Blocking stops them from messaging you."],
  ["How do I delete my account and data?", "Settings → Delete my account permanently removes your profile, videos, photos and sent messages."],
  ["I forgot my password.", "Use “Forgot password?” on the log-in page."],
];
export function Help() {
  return (
    <Doc title="Help" lead="Quick answers to common questions.">
      {FAQ.map(([q, a]) => <details key={q} className="rounded-2xl bg-cream-200 p-4"><summary className="cursor-pointer font-bold text-forest-700">{q}</summary><p className="mt-2">{a}</p></details>)}
      <h2 id="contact">Contact</h2><p>The quickest way to reach the team is the <Link to="/feedback">feedback form</Link>: choose “Safety” for anything urgent about a person or content. Include an email address if you'd like a reply.</p>
    </Doc>
  );
}

export function Guidelines() {
  return (
    <Doc title="Community guidelines" lead="Be kind, be honest, stay safe.">
      <h2>Be respectful</h2><ul><li>Treat every member with kindness. No harassment, hate or discrimination.</li><li>Respect “no”. If someone isn't interested, let it go.</li></ul>
      <h2>Be honest</h2><ul><li>Use your own photos and videos, and describe your skills truthfully.</li><li>No impersonation or fake profiles.</li></ul>
      <h2>Keep it a skill swap</h2><ul><li>SkillCircle is for exchanging skills, not for selling, recruiting or asking for money.</li><li>Agree up front what each person will teach and learn.</li></ul>
      <h2>Stay safe</h2><ul><li>Meet in public places first and tell a friend where you're going.</li><li>Never share your home address, financial details or passwords.</li><li>Don't film or photograph others without their consent.</li></ul>
      <h2>What happens if rules are broken</h2><p>Reports are reviewed and can lead to removal of content or accounts. Use <b>Report</b> or <b>Block</b> any time.</p>
    </Doc>
  );
}

export function Privacy() {
  return (
    <Doc title="Privacy" lead="What we collect, why, and the control you have.">
      <p><b>Note:</b> this is a plain-language summary for a development build. Replace it with your own reviewed privacy policy before launching publicly.</p>
      <h2>What we collect</h2><ul><li><b>Account:</b> email and a hashed password (we never store your password).</li><li><b>Profile:</b> name, date of birth (to confirm you're 18+), skills, availability and notes you choose to add.</li><li><b>Optional:</b> gender, sexuality, pronouns. Private unless you choose to show them.</li><li><b>Location:</b> only if you share it. Others see an approximate distance, never coordinates or addresses.</li><li><b>Media:</b> optional profile photo and your skill videos. Videos can reveal faces and surroundings: you control visibility and can delete them.</li><li><b>Messages</b> you send, and reports/feedback you submit.</li><li><b>Verification:</b> only your consent and the result. In demo mode nothing is verified for real.</li></ul>
      <h2>Why</h2><p>To run the service: authenticate you, show relevant nearby people, deliver messages and keep the community safe.</p>
      <h2>Your choices</h2><ul><li>Edit or hide optional details in <Link to="/settings">Settings</Link>.</li><li>Delete any video, or your whole account and data, at any time.</li><li>Ask questions or request help via the <Link to="/feedback">feedback form</Link>.</li></ul>
    </Doc>
  );
}

const fbSchema = z.object({ category: z.string(), message: z.string().trim().min(5, "Please write at least 5 characters").max(3000), contact_email: z.string().trim().email("That doesn't look like an email").or(z.literal("")) });
export function Feedback() {
  const { config, session } = useAuth(); const [done, setDone] = useState(false); const [err, setErr] = useState<string | null>(null);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<z.infer<typeof fbSchema>>({ resolver: zodResolver(fbSchema), defaultValues: { category: "idea", message: "", contact_email: "" } });
  const onSubmit = handleSubmit(async (v) => { setErr(null); try { await api("/feedback", { body: { category: v.category, message: v.message, contact_email: v.contact_email || undefined } }); setDone(true); reset(); } catch (e) { setErr(errorMessage(e)); } });
  return (
    <Doc title="Feedback" lead="Ideas, bugs, kind words, safety concerns: we read everything.">
      {done && <Alert tone="success" title="Thank you!">Your message reached us.</Alert>}
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {err && <Alert>{err}</Alert>}
        <Field label="What is this about?">{(p) => <Select {...p} {...register("category")}>{(config?.options.feedback_categories ?? [{ value: "idea", label: "Idea" }, { value: "other", label: "Other" }]).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>}</Field>
        <Field label="Your message" error={errors.message?.message}>{(p) => <Textarea {...p} rows={6} {...register("message")} />}</Field>
        {!session && <Field label="Email for a reply" optional error={errors.contact_email?.message}>{(p) => <Input {...p} type="email" {...register("contact_email")} />}</Field>}
        <Button type="submit" loading={isSubmitting}>Send feedback</Button>
      </form>
    </Doc>
  );
}

export function NotFound() {
  return <div className="mx-auto max-w-lg px-4 py-24 text-center"><p className="font-display text-7xl font-bold text-coral-500">404</p><h1 className="mt-2 text-3xl font-bold">This page wandered off</h1><p className="mt-2 text-ink-500">The link may be old, or the page may have moved.</p><div className="mt-6 flex justify-center gap-2"><Link to="/" className="btn-primary">Go home</Link><Link to="/discover" className="btn-soft">Discover</Link></div></div>;
}
