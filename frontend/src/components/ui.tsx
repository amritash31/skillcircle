import { createContext, forwardRef, useCallback, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { createPortal } from "react-dom";

const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");
export { cx };

// ------------------------------------------------------------------ Button
type Variant = "primary" | "coral" | "soft" | "ghost" | "outline" | "danger";
export function Button({ variant = "primary", loading, className, children, disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean }) {
  return (
    <button {...rest} disabled={disabled || loading} aria-busy={loading || undefined} className={cx(`btn-${variant}`, className)}>
      {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

// ------------------------------------------------------------------ Form fields
interface FieldProps { label: string; hint?: ReactNode; error?: string; optional?: boolean; children: (p: { id: string; "aria-invalid": boolean; "aria-describedby"?: string }) => ReactNode }
export function Field({ label, hint, error, optional, children }: FieldProps) {
  const id = useId();
  const desc = error ? `${id}-err` : hint ? `${id}-hint` : undefined;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="flex items-baseline justify-between text-sm font-bold text-forest-700">
        <span>{label}</span>{optional && <span className="text-xs font-normal text-ink-400">optional</span>}
      </label>
      {children({ id, "aria-invalid": !!error, "aria-describedby": desc })}
      {error ? <p id={`${id}-err`} role="alert" className="text-sm font-medium text-red-700">{error}</p> : hint ? <p id={`${id}-hint`} className="text-xs text-ink-400">{hint}</p> : null}
    </div>
  );
}
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(({ className, invalid, ...p }, ref) => <input ref={ref} {...p} className={cx("input", (invalid || p["aria-invalid"]) && "input-error", className)} />);
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => <textarea ref={ref} {...p} className={cx("input min-h-[7rem] resize-y", p["aria-invalid"] && "input-error", className)} />);
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...p }, ref) => <select ref={ref} {...p} className={cx("input appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2220%22 height=%2220%22 viewBox=%220 0 20 20%22><path fill=%22%231f4d3a%22 d=%22M5 7l5 6 5-6z%22/></svg>')] bg-[length:20px] bg-[right_1rem_center] bg-no-repeat pr-10", className)} />);

/** Big tappable option (radio/checkbox look) used in onboarding and filters. */
export function OptionTile({ selected, onClick, children, multi, disabled }: { selected: boolean; onClick: () => void; children: ReactNode; multi?: boolean; disabled?: boolean }) {
  return (
    <button type="button" role={multi ? "checkbox" : "radio"} aria-checked={selected} disabled={disabled} onClick={onClick}
      className={cx("flex w-full items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left text-base font-medium transition", selected ? "border-forest-600 bg-forest-50 text-forest-800" : "border-cream-300 bg-white hover:border-forest-200", disabled && "opacity-50")}>
      <span className={cx("grid h-5 w-5 shrink-0 place-items-center border-2", multi ? "rounded-md" : "rounded-full", selected ? "border-forest-600 bg-forest-600 text-white" : "border-cream-300")} aria-hidden>
        {selected && <svg viewBox="0 0 12 12" className="h-3 w-3"><path d="M2 6.5l2.5 2.5L10 3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
      </span>
      {children}
    </button>
  );
}

export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <div><label htmlFor={id} className="block text-sm font-bold text-forest-700">{label}</label>{hint && <p className="text-xs text-ink-400">{hint}</p>}</div>
      <button id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={cx("relative h-7 w-12 shrink-0 rounded-full transition", checked ? "bg-forest-600" : "bg-cream-300", disabled && "opacity-50")}>
        <span className={cx("absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all", checked ? "left-6" : "left-1")} />
      </button>
    </div>
  );
}

// ------------------------------------------------------------------ Display bits
const CHIP: Record<string, string> = { green: "bg-forest-50 text-forest-700", coral: "bg-coral-50 text-coral-700", lavender: "bg-lavender-50 text-lavender-700", neutral: "bg-cream-200 text-ink-500" };
export function Chip({ tone = "neutral", children, className, title }: { tone?: keyof typeof CHIP; children: ReactNode; className?: string; title?: string }) {
  return <span title={title} className={cx("chip", CHIP[tone], className)}>{children}</span>;
}

const PALETTE = ["bg-forest-500", "bg-coral-500", "bg-lavender-500", "bg-[#3b7d9c]", "bg-[#d9922e]", "bg-[#b5527a]"];
export function Avatar({ src, name, size = 48, className }: { src?: string | null; name: string; size?: number; className?: string }) {
  const [broken, setBroken] = useState(false);
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
  const colour = PALETTE[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];
  const style = { width: size, height: size, fontSize: size * 0.38 };
  if (src && !broken) return <img src={src} alt="" onError={() => setBroken(true)} style={style} className={cx("shrink-0 rounded-full object-cover", className)} />;
  return <span aria-hidden style={style} className={cx("grid shrink-0 place-items-center rounded-full font-display font-bold text-white", colour, className)}>{initials}</span>;
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div role="status" className="flex flex-col items-center gap-3 text-forest-600">
      <span className="h-9 w-9 animate-spin rounded-full border-4 border-forest-100 border-t-forest-600" />
      {label ? <span className="text-sm font-medium">{label}</span> : <span className="sr-only">Loading</span>}
    </div>
  );
}

export function Alert({ tone = "error", title, children, action }: { tone?: "error" | "info" | "warn" | "success"; title?: string; children?: ReactNode; action?: ReactNode }) {
  const t = { error: "border-red-300 bg-red-50 text-red-900", info: "border-lavender-300 bg-lavender-50 text-lavender-700", warn: "border-amber-300 bg-amber-50 text-amber-900", success: "border-forest-200 bg-forest-50 text-forest-800" }[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cx("flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm", t)}>
      <div>{title && <p className="font-bold">{title}</p>}{children && <div className={title ? "mt-0.5" : ""}>{children}</div>}</div>
      {action}
    </div>
  );
}

export function EmptyState({ title, children, action, icon = "🌱" }: { title: string; children?: ReactNode; action?: ReactNode; icon?: string }) {
  return (
    <div className="card mx-auto flex max-w-lg flex-col items-center gap-3 px-6 py-12 text-center">
      <span className="text-4xl" aria-hidden>{icon}</span>
      <h3 className="text-xl font-bold">{title}</h3>
      {children && <p className="text-ink-500">{children}</p>}
      {action}
    </div>
  );
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)} aria-label={label} className="h-2 w-full overflow-hidden rounded-full bg-cream-300">
      <div className="h-full rounded-full bg-forest-600 transition-all duration-500" style={{ width: `${value}%` }} />
    </div>
  );
}

// ------------------------------------------------------------------ Modal
export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && ref.current) {
        const f = ref.current.querySelectorAll<HTMLElement>("a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex='-1'])");
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; prev?.focus(); };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-end bg-ink/50 p-0 sm:place-items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className="card max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-b-none p-6 shadow-lift sm:rounded-3xl">
        <h2 id={titleId} className="mb-3 text-2xl font-bold">{title}</h2>
        <div className="space-y-4">{children}</div>
        {footer && <div className="mt-6 flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>, document.body);
}

// ------------------------------------------------------------------ Toasts
interface Toast { id: number; text: string; tone: "success" | "error" | "info" }
const ToastCtx = createContext<(text: string, tone?: Toast["tone"]) => void>(() => undefined);
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast["tone"] = "success") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, tone }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4">
        {items.map((t) => <div key={t.id} className={cx("pointer-events-auto rounded-full px-5 py-2.5 text-sm font-bold text-white shadow-lift", t.tone === "error" ? "bg-red-700" : t.tone === "info" ? "bg-lavender-700" : "bg-forest-700")}>{t.text}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}

// ------------------------------------------------------------------ Brand
export function Logo({ className, name = "SkillCircle", light }: { className?: string; name?: string; light?: boolean }) {
  return (
    <span className={cx("inline-flex items-center gap-2 font-display text-xl font-bold", light ? "text-cream-50" : "text-forest-700", className)}>
      <svg viewBox="0 0 40 28" className="h-7 w-10" aria-hidden><circle cx="14" cy="14" r="9" fill="none" stroke={light ? "#fbf6ec" : "#1f4d3a"} strokeWidth="4" /><circle cx="26" cy="14" r="9" fill="none" stroke="#e0654f" strokeWidth="4" /></svg>
      {name}
    </span>
  );
}
