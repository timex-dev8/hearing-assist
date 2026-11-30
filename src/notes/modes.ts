import type { GlassName } from '../components/ui';
import { modes, templates, type Mode } from '../../shared/modes';
export { modes, templates, type Mode };

export const modeInfo: Record<Mode, { icon: GlassName; css: string; gets: string; when: string; short: string; asks: [string, string] }> = {
  Lecture: { short: 'A class you’ll be tested on', icon: 'graduation-cap', css: 'mode-lecture', when: 'A class or talk you’ll be tested on',
    gets: 'Key terms, main ideas, examples and study questions', asks: ['What should I review?', 'Explain the hardest idea simply'] },
  Presentation: { short: 'Slides or a pitch', icon: 'easel', css: 'mode-presentation', when: 'Someone presenting slides or a pitch',
    gets: 'Main message, outline, takeaways and questions to ask', asks: ['What was the main point?', 'What evidence did they give?'] },
  Meeting: { short: 'A team or group meeting', icon: 'conference-call', css: 'mode-meeting', when: 'A team, project or group meeting',
    gets: 'Decisions, action items and open questions', asks: ['What did we decide?', 'Who is doing what?'] },
  Seminar: { short: 'People trading views', icon: 'chat', css: 'mode-seminar', when: 'A discussion where people trade views',
    gets: 'Arguments, agreements, disagreements and ideas to follow up', asks: ['What were the main positions?', 'Where did people disagree?'] },
};
export const modeIcons = Object.fromEntries(modes.map(m => [m, modeInfo[m].icon])) as Record<Mode, GlassName>;
export const modeShort = Object.fromEntries(modes.map(m => [m, modeInfo[m].short])) as Record<Mode, string>;
export const modeClasses = Object.fromEntries(modes.map(m => [m, modeInfo[m].css])) as Record<Mode, string>;
/** Sessions saved before Presentation and Seminar existed are still Lecture or Meeting. */
export const asMode = (value: unknown): Mode => (modes as readonly unknown[]).includes(value) ? value as Mode : 'Lecture';
