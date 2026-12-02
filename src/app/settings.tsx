import { useId, type ReactNode } from 'react';
import { Link } from 'wouter';
import { Page } from './shell';
import { Banner, Choice, GlassIcon, Icon, Switch, type GlassName } from '../components/ui';
import { usePreferences } from '../settings/use-preferences';
import { DetailChoice } from '../notes/detail-choice';
import { BackupSection } from './backup';
import {
  appearanceNames, colorNames, fontNames, presetNames, resolveCaption, sizeNames, sizeSteps,
  type Appearance, type Colors, type Font, type Preferences, type Preset, type Spacing,
} from '../settings/caption-style';

/** A settings group: the label (and an optional hint) in a left column on a desktop, above the content on a phone. */
function Section({ title, children, hint, plain }: { title: string; children: ReactNode; hint?: ReactNode; plain?: boolean }) {
  const id = useId();
  return <section className="settings-section" aria-labelledby={id}>
    <div className="settings-label"><h2 className="block-title" id={id}>{title}</h2>{hint && <p className="meta">{hint}</p>}</div>
    {plain ? children : <div className="card list">{children}</div>}
  </section>;
}
function Note({ icon, children }: { icon: GlassName; children: ReactNode }) {
  return <div className="card settings-note"><GlassIcon name={icon} size={32} /><p>{children}</p></div>;
}

export function Settings({ onRestored }: { onRestored: () => Promise<void> }) {
  const { prefs, update, error } = usePreferences();
  return <Page title="Settings" className="settings">
    {!!error && <Banner>{error}</Banner>}
    <Section title="Appearance" plain>
      <Choice variant="segmented" label="Appearance" values={['light', 'dark', 'system'] as Appearance[]} selected={prefs.appearance}
        names={appearanceNames} onChange={appearance => update({ appearance })} />
    </Section>
    <Section title="Captions" hint="Caption text also grows with your system text size.">
      <Link href="/app/settings/captions" className="list-row pressable" data-navigates>
        <span className="row-text"><span className="row-title">Caption style</span><span className="row-detail">Size, spacing, font and colors</span></span>
        <span className="style-chip"><span aria-hidden="true">Aa</span> {presetNames[prefs.preset]}</span>
        <Icon name="chevron" size={16} />
      </Link>
      <Switch checked={prefs.timestamps} onChange={timestamps => update({ timestamps })} title="Show times in live captions" />
    </Section>
    <Section title="AI notes" hint="Higher detail keeps more of the transcript in your notes.">
      <DetailChoice />
    </Section>
    <Section title="Accessibility">
      <Switch checked={prefs.announce} onChange={announce => update({ announce })} title="Read new captions to VoiceOver"
        detail="Screen readers announce each caption once it’s finished." />
      <Switch checked={prefs.flash} onChange={flash => update({ flash })} title="Flash when the microphone stops"
        detail="One short flash if captions stop on their own. A red message always appears too." />
    </Section>
    <Section title="Your notes" hint="A backup file brings everything back if the browser clears its data, or on another device." plain>
      <BackupSection onRestored={onRestored} />
    </Section>
    <Section title="Privacy" plain>
      <Note icon="lock">While captions are on, audio goes to Google Gemini to turn speech into text and isn’t kept. Notes and answers also use Gemini, only for sessions where you allow it. Sessions are saved in this browser on this device and don’t sync yet.</Note>
    </Section>
    <Section title="Open it like an app" plain>
      <Note icon="home">In Chrome, choose Install. On iPhone, tap Share, then Add to Home Screen.</Note>
    </Section>
    <p className="about meta"><a href="/?about" className="text-link">About Clarity</a> · Icons by <a href="https://icons8.com" className="text-link" target="_blank" rel="noopener noreferrer">Icons8</a></p>
  </Page>;
}

const presetOrder: Preset[] = ['default', 'large', 'contrast', 'classic', 'custom'];

export function CaptionSettings() {
  const { prefs, update, error } = usePreferences();
  const sizeId = useId();
  const style = resolveCaption(prefs);
  const index = sizeSteps.indexOf(style.size as typeof sizeSteps[number]);
  // Editing any custom option starts from the style the person can see right now.
  const edit = (change: Partial<Preferences>) => update(prefs.preset === 'custom' ? change
    : { font: style.font, size: index, spacing: style.spacing, colors: style.colors, ...change, preset: 'custom' });
  return <Page title="Caption style" back={{ href: '/app/settings', label: 'Settings' }} className="settings captions-settings">
    {!!error && <Banner>{error}</Banner>}
    <figure className={'caption-preview' + (style.colors !== 'auto' ? ' fixed-colors' : '')}>
      {style.colors === 'auto' && <span className="aura" aria-hidden="true"><i /><i /></span>}
      <p className="caption-sample">The mitochondria turns food into energy the cell can use.</p>
      <figcaption className="visually-hidden">Preview of {presetNames[prefs.preset]} captions</figcaption>
    </figure>
    <section className="settings-section" aria-labelledby="style-h">
      <h2 className="block-title" id="style-h">Style</h2>
      <Choice labelledBy="style-h" values={presetOrder} selected={prefs.preset} names={presetNames} onChange={preset => update({ preset })} />
    </section>
    <Section title="Size and spacing" hint="Changing size, spacing, font or colors switches the style to Custom.">
      <div className="list-row stack">
        <label className="row-title" htmlFor={sizeId}>Text size <span className="row-value">{sizeNames[index]}</span></label>
        <div className="slider">
          <span aria-hidden="true" className="slider-a small">A</span>
          <input id={sizeId} type="range" min={0} max={sizeSteps.length - 1} step={1} value={index}
            aria-valuetext={sizeNames[index]} onChange={e => edit({ size: Number(e.target.value) })} />
          <span aria-hidden="true" className="slider-a large">A</span>
        </div>
      </div>
      <div className="list-row stack">
        <span className="row-title" id="spacing-h">Line spacing</span>
        <Choice variant="segmented" labelledBy="spacing-h" values={['normal', 'roomy'] as Spacing[]} selected={style.spacing}
          names={{ normal: 'Normal', roomy: 'Roomy' }} onChange={spacing => edit({ spacing })} />
      </div>
    </Section>
    <section className="settings-section" aria-labelledby="font-h">
      <h2 className="block-title" id="font-h">Font</h2>
      <Choice variant="cards" labelledBy="font-h" values={Object.keys(fontNames) as Font[]} selected={style.font}
        names={fontNames} classes={{ system: 'font-system', rounded: 'font-rounded', hyperlegible: 'font-hyperlegible' }} onChange={font => edit({ font })} />
    </section>
    <section className="settings-section" aria-labelledby="colors-h">
      <h2 className="block-title" id="colors-h">Colors</h2>
      <Choice variant="cards" labelledBy="colors-h" values={Object.keys(colorNames) as Colors[]} selected={style.colors}
        names={colorNames} classes={Object.fromEntries(Object.keys(colorNames).map(c => [c, 'swatch-' + c]))} onChange={colors => edit({ colors })} />
    </section>
  </Page>;
}
