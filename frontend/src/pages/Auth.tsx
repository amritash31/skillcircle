import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { api, errorMessage, fieldErrors } from "../lib/api";
import { homeFor, useAuth } from "../lib/auth";
import { Alert, Button, Field, Input } from "../components/ui";

function Shell({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto grid max-w-md px-4 py-10 sm:py-16">
      <div className="card p-6 sm:p-8">
        <h1 className="text-3xl font-bold">{title}</h1>
        <p className="mt-1 text-ink-500">{sub}</p>
        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}

const loginSchema = z.object({ email: z.string().trim().min(1, "Enter your email").email("That doesn't look like an email address"), password: z.string().min(1, "Enter your password") });
export function Login() {
  const { login } = useAuth(); const nav = useNavigate(); const loc = useLocation();
  const [err, setErr] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });
  const onSubmit = handleSubmit(async (v) => {
    setErr(null);
    try { const s = await login(v.email, v.password); const from = (loc.state as any)?.from; nav(s.onboarding_completed && from ? from : homeFor(s), { replace: true }); }
    catch (e) { setErr(errorMessage(e)); }
  });
  return (
    <Shell title="Welcome back" sub="Log in to see who's nearby.">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {err && <Alert>{err}</Alert>}
        <Field label="Email" error={errors.email?.message}>{(p) => <Input {...p} type="email" autoComplete="email" {...register("email")} />}</Field>
        <Field label="Password" error={errors.password?.message}>{(p) => <Input {...p} type="password" autoComplete="current-password" {...register("password")} />}</Field>
        <Button type="submit" loading={isSubmitting} className="w-full">Log In</Button>
        <div className="flex justify-between text-sm"><Link to="/forgot-password" className="font-bold text-forest-600 underline">Forgot password?</Link><Link to="/signup" className="font-bold text-forest-600 underline">Create an account</Link></div>
      </form>
      <DemoHint />
    </Shell>
  );
}
function DemoHint() {
  const { config } = useAuth();
  if (!config?.demo_mode) return null;
  return <p className="mt-6 rounded-2xl bg-lavender-50 p-3 text-xs text-lavender-700"><b>Demo mode:</b> after running <code>python -m app.seed</code> you can log in as <code>meera@demo.skillcircle.local</code> with <code>DemoPass-2026!</code>. These are fictional accounts.</p>;
}

export function Signup() {
  const { register: signup, config } = useAuth(); const nav = useNavigate();
  const min = config?.limits.password_min_length ?? 10;
  const schema = z.object({
    email: z.string().trim().min(1, "Enter your email").email("That doesn't look like an email address"),
    password: z.string().min(min, `Use at least ${min} characters`),
    confirm: z.string().min(1, "Type your password again"),
  }).refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match" });
  const [err, setErr] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  const onSubmit = handleSubmit(async (v) => {
    setErr(null);
    try { await signup(v.email, v.password, v.confirm); nav("/onboarding", { replace: true }); }
    catch (e) {
      const fe = fieldErrors(e); let shown = false;
      for (const [k, m] of Object.entries(fe)) { const f = k === "password_confirm" ? "confirm" : k; if (f === "email" || f === "password" || f === "confirm") { setError(f, { message: m }); shown = true; } }
      if (!shown) setErr(errorMessage(e));
    }
  });
  return (
    <Shell title="Join the community" sub="Create your account, then build your profile one question at a time.">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {err && <Alert>{err}</Alert>}
        <Field label="Email" error={errors.email?.message}>{(p) => <Input {...p} type="email" autoComplete="email" {...register("email")} />}</Field>
        <Field label="Password" hint={`At least ${min} characters. A longer phrase is better than a clever short one.`} error={errors.password?.message}>{(p) => <Input {...p} type="password" autoComplete="new-password" {...register("password")} />}</Field>
        <Field label="Confirm password" error={errors.confirm?.message}>{(p) => <Input {...p} type="password" autoComplete="new-password" {...register("confirm")} />}</Field>
        <Button type="submit" loading={isSubmitting} className="w-full">Create account</Button>
        <p className="text-xs text-ink-400">By joining you agree to our <Link to="/community-guidelines" className="underline">Community Guidelines</Link> and <Link to="/privacy" className="underline">Privacy notice</Link>.</p>
        <p className="text-sm">Already a member? <Link to="/login" className="font-bold text-forest-600 underline">Log in</Link></p>
      </form>
    </Shell>
  );
}

export function ForgotPassword() {
  const [done, setDone] = useState(false); const [err, setErr] = useState<string | null>(null);
  const { config } = useAuth();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<{ email: string }>({ resolver: zodResolver(z.object({ email: z.string().trim().email("Enter a valid email") })) });
  const onSubmit = handleSubmit(async (v) => { setErr(null); try { await api("/auth/forgot-password", { body: v }); setDone(true); } catch (e) { setErr(errorMessage(e)); } });
  return (
    <Shell title="Reset your password" sub="We'll email you a link if there's an account for that address.">
      {done ? (
        <div className="space-y-3"><Alert tone="success" title="Check your inbox">If that email has an account, a reset link is on its way.</Alert>
          {config?.demo_mode && <Alert tone="info">Development mode: no real email is sent. The link is printed in the backend log and saved in <code>backend/dev_outbox/</code>.</Alert>}
          <Link to="/login" className="btn-soft w-full">Back to log in</Link></div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {err && <Alert>{err}</Alert>}
          <Field label="Email" error={errors.email?.message}>{(p) => <Input {...p} type="email" autoComplete="email" {...register("email")} />}</Field>
          <Button type="submit" loading={isSubmitting} className="w-full">Send reset link</Button>
        </form>
      )}
    </Shell>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams(); const token = params.get("token") || ""; const nav = useNavigate();
  const { config } = useAuth(); const min = config?.limits.password_min_length ?? 10;
  const schema = z.object({ password: z.string().min(min, `Use at least ${min} characters`), confirm: z.string() }).refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match" });
  const [err, setErr] = useState<string | null>(null); const [ok, setOk] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  const onSubmit = handleSubmit(async (v) => { setErr(null); try { await api("/auth/reset-password", { body: { token, password: v.password, password_confirm: v.confirm } }); setOk(true); setTimeout(() => nav("/login"), 1500); } catch (e) { setErr(errorMessage(e)); } });
  if (!token) return <Shell title="Link missing" sub="Open the link from your reset email, or request a new one."><Link to="/forgot-password" className="btn-primary w-full">Request a new link</Link></Shell>;
  return (
    <Shell title="Choose a new password" sub="You'll be signed out everywhere else.">
      {ok ? <Alert tone="success">Password updated. Taking you to log in…</Alert> : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {err && <Alert>{err}</Alert>}
          <Field label="New password" error={errors.password?.message}>{(p) => <Input {...p} type="password" autoComplete="new-password" {...register("password")} />}</Field>
          <Field label="Confirm new password" error={errors.confirm?.message}>{(p) => <Input {...p} type="password" autoComplete="new-password" {...register("confirm")} />}</Field>
          <Button type="submit" loading={isSubmitting} className="w-full">Update password</Button>
        </form>)}
    </Shell>
  );
}
