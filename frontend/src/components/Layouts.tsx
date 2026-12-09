import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Avatar, Button, Logo, cx } from "./ui";

export const FOOTER_LINKS = [
  ["About Us", "/about"], ["Help", "/help"], ["Feedback", "/feedback"], ["Community Guidelines", "/community-guidelines"], ["Privacy", "/privacy"], ["Contact", "/help#contact"],
] as const;

export function Footer({ wide }: { wide?: boolean }) {
  const { config } = useAuth();
  const box = wide ? "px-[5vw]" : "max-w-6xl px-4 sm:px-6";
  return (
    <footer className="mt-20 bg-forest-800 text-cream-100">
      <div className={`mx-auto flex ${box} flex-col gap-6 py-10 md:flex-row md:items-center md:justify-between`}>
        <div className="space-y-2"><Logo light name={config?.app_name} /><p className="max-w-xs text-sm text-cream-200/80">Everyone has something to teach and something to learn.</p></div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium">
          {FOOTER_LINKS.map(([t, to]) => <Link key={t} to={to} className="hover:text-coral-100 hover:underline">{t}</Link>)}
        </nav>
      </div>
    </footer>
  );
}

/** Marketing / auth pages */
export function PublicLayout({ children, wide }: { children?: ReactNode; wide?: boolean }) {
  const { session, config } = useAuth();
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2">Skip to content</a>
      <header className={`mx-auto flex w-full items-center justify-between py-4 ${wide ? "px-[5vw]" : "max-w-6xl px-4 sm:px-6"}`}>
        <Link to="/" aria-label="Home"><Logo name={config?.app_name} /></Link>
        <nav aria-label="Main" className="flex items-center gap-1 sm:gap-2">
          <Link to="/about" className="btn-ghost hidden sm:inline-flex">About</Link>
          {session ? <Link to={session.onboarding_completed ? "/discover" : "/onboarding"} className="btn-primary">{session.onboarding_completed ? "Open app" : "Finish profile"}</Link> : (<>
            <Link to="/login" className="btn-ghost">Log In</Link>
            <Link to="/signup" className="btn-primary">Join the Community</Link></>)}
        </nav>
      </header>
      <main id="main" className="flex-1">{children ?? <Outlet />}</main>
      <Footer wide={wide} />
    </div>
  );
}

/** Signed-in app shell: top nav with search, discover, messages (unread), avatar and three-dot menu. */
export function AppLayout() {
  const { session, config, logout } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    const tick = () => api<{ unread: number }>("/conversations/unread-count", { silent401: true }).then((r) => live && setUnread(r.unread)).catch(() => undefined);
    tick();
    const t = setInterval(tick, 15000);
    return () => { live = false; clearInterval(t); };
  }, [loc.pathname]);

  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, []);

  const doLogout = async () => { await logout(); nav("/", { replace: true }); };
  const link = ({ isActive }: { isActive: boolean }) => cx("relative inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-bold transition", isActive ? "bg-forest-600 text-white" : "text-forest-700 hover:bg-forest-50");
  const MENU: [string, string][] = [["My Profile", "/my-profile"], ["Edit Profile", "/edit-profile"], ["My Videos", "/my-profile#videos"], ["Messages", "/messages"], ["About Us", "/about"], ["Help", "/help"], ["Feedback", "/feedback"], ["Community Guidelines", "/community-guidelines"], ["Privacy Settings", "/settings"], ["Donation", "/settings#donation"]];

  return (
    <div className="min-h-screen pb-24 sm:pb-0">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2">Skip to content</a>
      <header className="sticky top-0 z-30 border-b border-cream-300/70 bg-cream/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-2.5 sm:px-6">
          <Link to="/discover" aria-label="Discover"><Logo name={config?.app_name} className="mr-2" /></Link>
          <nav aria-label="Main" className="ml-auto hidden items-center gap-1 sm:flex">
            <NavLink to="/discover" className={link} end>Discover</NavLink>
            <NavLink to="/discover?focus=search" className={() => "btn-ghost"} aria-label="Search for skills"><svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="9" cy="9" r="6" /><path d="M14 14l4 4" strokeLinecap="round" /></svg>Search</NavLink>
            <NavLink to="/messages" className={link}>Messages{unread > 0 && <span aria-label={`${unread} unread`} className="grid h-5 min-w-5 place-items-center rounded-full bg-coral-500 px-1 text-xs text-white">{unread > 99 ? "99+" : unread}</span>}</NavLink>
          </nav>
          <div ref={menuRef} className="relative ml-auto flex items-center gap-1 sm:ml-1">
            <Link to="/my-profile" aria-label="My profile"><Avatar src={session?.photo_url} name={session?.display_name || session?.email || "Me"} size={38} /></Link>
            <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label="More options" onClick={() => setOpen((o) => !o)} className="grid h-10 w-10 place-items-center rounded-full text-forest-700 hover:bg-forest-50">
              <svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor" aria-hidden><circle cx="10" cy="4" r="1.7" /><circle cx="10" cy="10" r="1.7" /><circle cx="10" cy="16" r="1.7" /></svg>
            </button>
            {open && (
              <div role="menu" className="card absolute right-0 top-12 z-40 w-60 overflow-hidden py-2 shadow-lift">
                {MENU.map(([t, to]) => <Link role="menuitem" key={t} to={to} className="block px-4 py-2 text-sm font-medium hover:bg-forest-50">{t}</Link>)}
                <hr className="my-1 border-cream-300" />
                <button role="menuitem" onClick={doLogout} className="block w-full px-4 py-2 text-left text-sm font-bold text-coral-700 hover:bg-coral-50">Logout</button>
              </div>
            )}
          </div>
        </div>
      </header>
      {/* mobile bottom tabs */}
      <nav aria-label="Main (mobile)" className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-cream-300 bg-cream-50 py-2 sm:hidden">
        <NavLink to="/discover" className={link} end>Discover</NavLink>
        <NavLink to="/messages" className={link}>Messages{unread > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-coral-500 px-1 text-xs text-white">{unread}</span>}</NavLink>
        <NavLink to="/my-profile" className={link}>Me</NavLink>
      </nav>
      <main id="main" className="mx-auto max-w-6xl px-4 py-6 sm:px-6"><Outlet /></main>
      <Footer />
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-3xl font-bold sm:text-4xl">{title}</h1>{subtitle && <p className="mt-1 text-ink-500">{subtitle}</p>}</div>
      {actions}
    </div>
  );
}
export { Button };