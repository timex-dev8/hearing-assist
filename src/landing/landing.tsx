import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'wouter';
import { BrandMark } from '../components/brand';
import { presetNames } from '../settings/caption-style';
import { useReveal } from '../motion/use-reveal';
import { HeroDemo } from './hero-demo';
import '../styles/landing.css';

/** Icons are from Icons8 (credited in the footer). They sit beside text, so they're decorative. */
// Icons8 "Liquid Glass Color": decorative, each next to a text label.
const icon = (name: string) => `/icons/glass/${name}.png`;

/** A full-width frosted bar that stays at the top. On phones the section links fold into a Menu button. */
function NavBar() {
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    const onPointer = (e: PointerEvent) => { if (!bar.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onPointer); };
  }, [open]);

  const close = () => setOpen(false);
  const links = <>
    <a href="#how" onClick={close}>How it works</a>
    <a href="#access" onClick={close}>Accessibility</a>
    <a href="#privacy" onClick={close}>Privacy</a>
  </>;

  return <header className="l-bar" ref={bar} role="banner">
    <a href="#top" className="l-brand" aria-label="Clarity, home"><BrandMark />Clarity</a>
    <nav aria-label="Sections" className="l-links">{links}</nav>
    <Link href="/app" className="l-btn sm l-bar-cta">Open the app</Link>
    <button ref={button} type="button" className="l-menu-btn" aria-label="Menu" aria-expanded={open} aria-controls="l-menu"
      onClick={() => setOpen(o => !o)}>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        {open ? <><path d="M6 6 18 18" /><path d="M18 6 6 18" /></> : <><path d="M4 9h16" /><path d="M4 15h16" /></>}
      </svg>
    </button>
    {open && <nav id="l-menu" aria-label="Menu" className="l-menu">
      {links}
      <Link href="/app" className="l-btn block">Open the app</Link>
    </nav>}
  </header>;
}

/** A page section that fades in once when it scrolls into view. */
function Section({ id, reveal, labelledBy, className = '', children }: {
  id?: string; reveal: string; labelledBy: string; className?: string; children: ReactNode;
}) {
  const { ref, className: rv } = useReveal<HTMLElement>();
  return <section ref={ref} id={id} data-reveal={reveal} aria-labelledby={labelledBy} className={['l-sec', rv, className].filter(Boolean).join(' ')}>
    {children}
  </section>;
}

const capKeys = ['default', 'large', 'contrast', 'classic'] as const;
type CapKey = typeof capKeys[number];

function CaptionDemo() {
  const [style, setStyle] = useState<CapKey>('default');
  return <figure className="l-capbox">
    <div role="group" aria-label="Caption style" className="l-seg">
      {capKeys.map(k => <button key={k} type="button" aria-pressed={style === k} onClick={() => setStyle(k)}>{presetNames[k]}</button>)}
    </div>
    <div className={'l-cap-scr ' + style}>
      <p className="old">Osmosis is water moving across a membrane.</p>
      <p className="old"><span className="hl">That one will be on the exam, so mark it.</span></p>
      <p className="now">So in pure water, the cell swells.</p>
    </div>
    <figcaption>Try a style. The app has more sizes.</figcaption>
  </figure>;
}

const whoFor: [string, string, string][] = [
  ['deaf', 'Deaf', 'Read every word as it’s said. You don’t need to hear anything.'],
  ['hearing', 'Hard of hearing', 'Big, clear captions for when the sound isn’t enough.'],
  ['brain', 'ADHD', 'Drifted off? Mark it, catch up, and the notes keep track.'],
];
const access: [string, string][] = [
  ['tv', 'Five caption sizes, four color schemes'],
  ['speaker', 'Read aloud with VoiceOver'],
  ['flash-on', 'Screen flash when the mic stops'],
  ['keyboard', 'Works with a keyboard alone'],
  ['zoom-in', 'Usable at 200% text size'],
  ['contrast', 'Follows Reduce Motion and Increase Contrast'],
];
const steps: [string, string, string][] = [
  ['graduation-cap', 'Start a session', 'Pick Lecture, Seminar, Meeting or Presentation. Confirm the room knows.'],
  ['microphone', 'Read along, mark what matters', 'Captions appear as people speak. Tap Mark on anything you want back.'],
  ['note', 'Get notes that quote the room', 'A summary, key terms and your marks, each linked to its moment.'],
  ['cards', 'Study it later', 'Cards made from the session. Again or Got it, nothing more.'],
];
const faqs: [string, string][] = [
  ['Do I need to install anything?', 'No. It opens in Safari or Chrome, on a phone or a laptop.'],
  ['How accurate are the captions?', 'Close, not perfect. Names, technical terms and noisy rooms can trip it up. Every note links to the transcript, so you can check what was really said.'],
  ['Does it work offline?', 'No. Captions need an internet connection while you listen.'],
  ['Do speakers need to agree?', 'Yes. Before each session you confirm everyone knows they’re being captioned.'],
];


export function Landing() {
  useEffect(() => { document.title = 'Clarity · Live captions and notes for Deaf, hard of hearing and ADHD'; }, []);
  return <div className="landing">
    <a className="skip-link" href="#main">Skip to content</a>

    <div className="l-nav"><div className="l-wrap"><NavBar /></div></div>
    <section className="l-hero" aria-labelledby="hero-h">
      <div className="l-wrap">
        <div className="l-hero-grid" id="top">
          <div>
            <h1 id="hero-h">Every word in class, captioned and noted.</h1>
            <p className="l-lede">Live captions in the room, then notes linked to the moment each point was said.</p>
            <ul className="l-who-chips" aria-label="Made for people who are">
              {whoFor.map(([name, title]) => <li key={name}><img src={icon(name)} alt="" width={24} height={24} />{title}</li>)}
            </ul>
            <div className="l-acts">
              <Link href="/app" className="l-btn lg">Open the app</Link>
              <a href="#how" className="l-text-btn">See how it works</a>
            </div>
            <p className="l-fine">Safari and Chrome. No account, no meeting bot.</p>
          </div>
          <HeroDemo />
        </div>
        <ul className="l-does" aria-label="What it does">
          <li className="l-card"><img src={icon('microphone')} alt="" width={40} height={40} /><span><b>Record</b><span className="l">Captions appear as people speak</span></span></li>
          <li className="l-card"><img src={icon('pin')} alt="" width={40} height={40} /><span><b>Mark</b><span className="l">Tap once to keep a moment</span></span></li>
          <li className="l-card"><img src={icon('note')} alt="" width={40} height={40} /><span><b>Notes</b><span className="l">Each point links to when it was said</span></span></li>
        </ul>
      </div>
    </section>

    <main id="main">
      <Section id="how" reveal="how" labelledBy="how-h">
        <div className="l-wrap">
          <p className="l-kick">How it works</p>
          <h2 id="how-h" className="l-h2">From the lecture hall to your notes</h2>
          <ol className="l-steps">
            {steps.map(([name, title, line], i) => <li key={name}>
              <span className="n">{i + 1}</span>
              <img src={icon(name)} alt="" width={40} height={40} />
              <b>{title}</b>
              <span className="sl">{line}</span>
            </li>)}
          </ol>
        </div>
      </Section>

      <Section id="who" reveal="who" labelledBy="who-h" className="l-band">
        <div className="l-wrap">
          <p className="l-kick">Who it’s for</p>
          <h2 id="who-h" className="l-h2">Made for how you follow</h2>
          <div className="l-who">
            {whoFor.map(([name, title, line]) => <div key={name} className="l-card">
              <img src={icon(name)} alt="" width={48} height={48} />
              <h3>{title}</h3>
              <p>{line}</p>
            </div>)}
          </div>
        </div>
      </Section>

      <Section reveal="cap" labelledBy="cap-h">
        <div className="l-wrap l-capsec">
          <div>
            <p className="l-kick">Caption styles</p>
            <h2 id="cap-h" className="l-h2">Captions you can read from the back row</h2>
            <p className="l-leadx">Four styles and five sizes. Change them mid-lecture without stopping.</p>
          </div>
          <CaptionDemo />
        </div>
      </Section>

      <Section id="access" reveal="access" labelledBy="access-h" className="l-band">
        <div className="l-wrap">
          <p className="l-kick">Accessibility</p>
          <h2 id="access-h" className="l-h2">Accessible from the start</h2>
          <p className="l-leadx">Checked on every screen, every time we ship.</p>
          <ul className="l-acc">
            {access.map(([name, label]) => <li key={name} className="l-card"><img src={icon(name)} alt="" width={32} height={32} />{label}</li>)}
          </ul>
        </div>
      </Section>

      <Section id="privacy" reveal="privacy" labelledBy="privacy-h">
        <div className="l-wrap l-priv">
          <div>
            <p className="l-kick">Privacy</p>
            <h2 id="privacy-h" className="l-h2">Private by default</h2>
          </div>
          <dl className="l-card">
            <dt>Audio</dt><dd>Sent to be transcribed, then dropped. Clips aren’t kept.</dd>
            <dt>Notes</dt><dd>Saved in your browser, on this device. No account to sign in to.</dd>
            <dt>AI</dt><dd>Notes are written from the transcript. Turn AI notes off before you start and you get the transcript only.</dd>
          </dl>
        </div>
      </Section>

      <Section reveal="faq" labelledBy="faq-h" className="l-band">
        <div className="l-wrap l-faq">
          <div className="l-faq-head">
            <p className="l-kick">Questions</p>
            <h2 id="faq-h" className="l-h2">Before your first class</h2>
          </div>
          <div className="l-faq-list l-card">
            {faqs.map(([q, a]) => <details key={q}>
              <summary>{q}<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg></summary>
              <p>{a}</p>
            </details>)}
          </div>
        </div>
      </Section>

      <section className="l-end" aria-labelledby="end-h">
        <div className="l-wrap">
          <h2 id="end-h">Your next class, captioned.</h2>
          <div className="l-end-acts">
            <Link href="/app" className="l-btn lg">Open the app</Link>
            <span className="l-end-meta">Opens in your browser. No account.</span>
          </div>
        </div>
      </section>
    </main>

    <footer className="l-foot">
      <div className="l-wrap">
        <span className="l-foot-brand"><a href="#top" className="l-brand"><BrandMark size={24} />Clarity</a><span>Icons by <a href="https://icons8.com" rel="noopener">Icons8</a></span></span>
        <nav aria-label="Footer">
          <a href="#privacy">Privacy</a><a href="#access">Accessibility</a><Link href="/app">Open the app</Link>
        </nav>
      </div>
    </footer>
  </div>;
}
