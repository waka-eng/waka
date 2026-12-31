/**
 * ═══ SOMEBODY WHO ANSWERS (2026-12-29) ═══════════════════════════════════
 *
 * Under "Saved", when what was saved says plainly that they may not want to
 * live: one quiet row, and this page behind it. It is somewhere to go and never
 * something that comes: no popup, no question about them, nothing said of their
 * words. "<" is one press, and nobody is asked why they left.
 *
 * Two calls, each with what it is for over the press that makes it. The press
 * only opens the phone with the number in it. Where something has just been
 * done, the emergency number is first. In English WAKA does not know the
 * number where they live, so it names what to call and guesses none.
 *
 * Chosen over one number drawn large (it shouted, and hid the other one) and
 * over the calls in WAKA's own bubble (no room to say which is for what).
 */
import { t, type SupportedLocale } from '../lib/locales';
import { ChatBar } from './ChatBar';
import { DialogSurface } from './DialogSurface';
import { useNativeBack } from './SurfaceHeader';

export function SomebodyThere({ now, locale, gesture = null, over = false, stays = false, onBack }: {
  /** Something was just done: the emergency number is first. */
  now: boolean;
  /** Over another page, which still hears the phone's Back: then it is a layer of that page, and Back is its. */
  over?: boolean;
  /** It was open over a page that has just gone: it is the same page still, so nothing of it comes in again. */
  stays?: boolean;
  locale: SupportedLocale; gesture?: string | null; onBack: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key), numbers = locale === 'ko-KR';
  useNativeBack(onBack, gesture);
  const talk = { id: '109', why: say('thereTalkWhy'), who: say('thereTalk') }, emergency = { id: '119', why: say('thereEmergencyWhy'), who: say('thereEmergency') };
  return <div className="waka-page">
    <DialogSurface className="waka-over waka-over--line" motion="modal" modal={over} focusFirst={false} escapeLeavesAsModal={false}
      aria-label={say('thereTitle')} data-way-out="there" data-over={over || stays ? '' : undefined} data-stays={stays ? '' : undefined} onClose={onBack}>
      <h2 className="waka-line-title">{say('thereTitle')}</h2>
      <div className="waka-there" tabIndex={0} role="group" aria-label={say('thereTitle')}>
        <ul>{(now ? [emergency, talk] : [talk, emergency]).map(one => <li key={one.id}>
          {numbers ? <><p>{one.why}</p><a className="waka-line-ask" href={`tel:${one.id}`}>{one.who}</a></> : <><strong>{one.who}</strong><p>{one.why}</p></>}
        </li>)}</ul>
      </div>
      <ChatBar locale={locale} onBack={onBack} className="chat-list-bar" />
    </DialogSurface>
  </div>;
}
