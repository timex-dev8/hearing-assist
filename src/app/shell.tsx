import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { BrandMark } from '../components/brand';
import { GlassIcon, Icon, type GlassName } from '../components/ui';

/** Live captions take the whole screen; the app's navigation steps out of the way and out of the tab order. */
const Immersive = createContext<(on: boolean) => void>(() => {});
export const useImmersive = (on: boolean) => {
  const set = useContext(Immersive);
  useEffect(() => { set(on); return () => set(false); }, [on]);
};

type Place = { href: string; label: string; icon: GlassName; match: (path: string) => boolean };
const places: Place[] = [
  { href: '/app', label: 'Home', icon: 'home', match: p => p === '/app' || p === '/app/' },
  { href: '/app/notes', label: 'Notes', icon: 'note', match: p => p.startsWith('/app/notes') || p.startsWith('/app/session') },
  { href: '/app/study', label: 'Study', icon: 'cards', match: p => p.startsWith('/app/study') },
  { href: '/app/settings', label: 'Settings', icon: 'gear', match: p => p.startsWith('/app/settings') },
];

export function Shell({ children, due }: { children: ReactNode; due: number }) {
  const [path] = useLocation();
  const [immersive, setImmersive] = useState(false);
  const recording = path.startsWith('/app/new');
  const item = (p: Place) => {
    const on = p.match(path);
    return <Link key={p.href} href={p.href} className={'nav-item' + (on ? ' on' : '')} aria-current={on ? 'page' : undefined} data-navigates>
      <span className="nav-glyph"><GlassIcon name={p.icon} size={26} /></span>
      <span className="nav-label">{p.label}{p.icon === 'cards' && due > 0 && <span className="visually-hidden">, {due} cards due</span>}</span>
      {p.icon === 'cards' && due > 0 && <span className="nav-badge" aria-hidden="true">{due > 99 ? '99+' : due}</span>}
    </Link>;
  };
  return <Immersive.Provider value={setImmersive}>
    <div className={'app' + (immersive ? ' immersive' : '')}>
      <a className="skip-link" href="#content">Skip to content</a>
      <aside className="sidebar" inert={immersive}>
        {/* A full page load: the landing page is outside the app's router. */}
        <a href="/?about" className="wordmark" aria-label="Clarity, about the app"><BrandMark /><span>Clarity</span></a>
        <Link href="/app/new" className={'new-session' + (recording ? ' on' : '')} aria-current={recording ? 'page' : undefined} data-navigates>
          <GlassIcon name="microphone" size={24} /><span>New session</span>
        </Link>
        <nav aria-label="Main" className="side-nav">{places.map(item)}</nav>
      </aside>
      <main id="content" className="app-main">{children}</main>
      <nav className="bottom-nav" aria-label="Main" inert={immersive}>
        {places.slice(0, 2).map(item)}
        <Link href="/app/new" className={'nav-item record' + (recording ? ' on' : '')} aria-current={recording ? 'page' : undefined} data-navigates>
          <span className="nav-glyph"><GlassIcon name="microphone" size={30} /></span><span className="nav-label">Record</span>
        </Link>
        {places.slice(2).map(item)}
      </nav>
    </div>
  </Immersive.Provider>;
}

/** A screen inside the app: title (focused on arrival, for screen readers), optional back link, a small line above the
 *  title (`eyebrow`: the date, a count), a meta line below it (`sub`) and actions on the right. */
export function Page({ title, docTitle, children, back, actions, className = '', eyebrow, sub, hideTitle }: {
  title: string; docTitle?: string; children: ReactNode; back?: { href: string; label: string }; actions?: ReactNode;
  className?: string; eyebrow?: ReactNode; sub?: ReactNode; hideTitle?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = (docTitle ?? title) + ' · Clarity';
    const active = document.activeElement;
    if (!active || active === document.body || active.closest('[data-navigates]')) heading.current?.focus({ preventScroll: true });
  }, [title]);
  return <div className={'page ' + className}>
    <header className="page-head">
      {back && <Link href={back.href} className="back-link" data-navigates><Icon name="back" size={16} /><span>{back.label}</span></Link>}
      <div className="page-title-row">
        <div className="page-title-block">
          {eyebrow && <div className="page-eyebrow">{eyebrow}</div>}
          <h1 ref={heading} tabIndex={-1} className={hideTitle ? 'visually-hidden' : 'page-title'}>{title}</h1>
          {sub && <div className="page-sub">{sub}</div>}
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </div>
    </header>
    {children}
  </div>;
}
