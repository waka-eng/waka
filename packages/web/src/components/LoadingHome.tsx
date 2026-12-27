/**
 * THE LOADING SCREEN IS THE WORLD, EARLY.
 *
 * Two founder rulings, 2026-08-27: "loading page should be this black color"
 * (pointing at the world's own ground) and "can we have the character already
 * there in the loading screen? and continue your draft should say LOADING
 * instead". Loading used to be a white page with a word on it — the product
 * changing clothes twice on the way in. Now the way in looks like arriving:
 * the ground is already the ground, the companion is already home, and the
 * one line under it says the only fact there is.
 *
 * ═══ AND IT IS THE REAL COMPANION NOW, NOT A LIKENESS ═══════════════════
 *
 * Founder, with this screen beside the world: "current loading page is so
 * ugly. Why can't it not be the same character that we see here in the
 * loading screen as well?"
 *
 * WHAT WAS HERE: six absolutely-positioned divs with their own geometry —
 * a dome built from a four-value border-radius, two nubs at `bottom: 26`,
 * eyes at `33%`, and five hex literals. A hand-drawn SECOND OPINION about
 * the anatomy, which is precisely the class of thing `rest-pose.test.ts`
 * exists to prevent between the loop and `restPose`, written before that
 * function existed and never revisited after it did. It did not match, and
 * the mismatch is the complaint: the nubs sat low and overlapped the chin,
 * the dome was an ellipse rather than the baked body, and the whole face was
 * smooth where the real one carries the emulsion.
 *
 * SO IT DRAWS THE SAME POSE THE PAGES DRAW. `Companion` is `restPose` with
 * every behaviour at zero, built from the anatomy constants the frame loop
 * imports, so there is now exactly one creature in this product and three
 * places that ask for it.
 *
 * THE COST, STATED. `Companion` pulls the raster and the body bake into the
 * entry chunk, where before this screen cost six divs. It is the right
 * trade: the alternative is a drawing that is wrong, and wrong on the first
 * screen anybody sees. The bake is a few hundred lines of arithmetic over a
 * canvas the size of the creature, which is not what anyone is waiting for.
 *
 * WHAT IS STILL INLINE, AND WHY. The ground. This renders
 * BEFORE `.jar` exists, outside the subtree that defines every `--jar-*`
 * token, so `var()` would resolve to nothing — the drawer once portalled to
 * `document.body` and lost the whole palette the same way. `Companion` reads
 * the ramp through `getComputedStyle` WITH FALLBACKS that match `home.css`,
 * so it is correct here by design rather than by luck.
 */

import { Companion } from "./Companion";
import { REST_BLEED } from "../character/raster";
import { Door } from "./Door";
import { readStoredLocale, t } from "../lib/locales";
import { CREATURE_PRESENT } from "../character/sizes";

/* `--jar-atmos`'s own value. One night across the world and the pages —
   founder: "I like the darker shade shown in Now" — and this is the first
   thing anybody sees of it, so it cannot be the old lighter literal. */
const ground = "#05080f";

/**
 * HOW LARGE THE CREATURE IS DRAWN HERE: HOME'S SIZE.
 *
 * Founder, 2026-08-28: "character shouldnt be responsive to screensize. it
 * should always be consistent size" (`CHAR_SIZE` in `canvas/simulation.ts`).
 * This screen kept 190 from the drawing it replaced, so on every arrival the
 * creature stood at 190 and then shrank to home's 120 in the same spot the
 * moment home was ready: the world moving though nobody moved it (Law 6),
 * found on the whole-flow walk of 2026-12-26 with this screen laid beside
 * home ("consistent across entire experience"). REPLACES "the size the old
 * drawing occupied, so the screen does not jump between a build and the
 * next": the jump that mattered was the one into home.
 */
const CREATURE = CREATURE_PRESENT;
/**
 * THE DRAWN BOX, which is the creature plus the room its nubs need.
 *
 * `Companion` pads by `REST_BLEED` on each side so the nubs are not clipped
 * (see the constant in `character/raster.ts`) and that padded figure is
 * what it sets as `--waka-companion-size`. The lights below are placed from
 * the body's own half-height, so they use the same number rather than
 * `CREATURE`, or they would sit into the creature's chin.
 */
const BODY = CREATURE + Math.ceil(CREATURE * REST_BLEED) * 2;

/**
 * WHEN THE WAIT IS OVER AND THE ANSWER WAS NO.
 *
 * Home drew this screen over its own failure text at z 60 while the failure
 * text sat at z 7, so a home that could not load said LOADING forever. So
 * the loading screen itself turns into the failure.
 *
 * ON THE ONE SKELETON (2026-12-26, the whole-flow walk; founder: "Every
 * single text and design component must earn its place"; "consistent across
 * entire experience"). The failure was a fourth look of its own: a 190px
 * creature, another typeface and a blue-grey ink written inline, and two
 * outlined buttons of equal weight. A screen that cannot load is a page
 * before home, so it stands on the frame every page before home stands on
 * (`Door`): the creature says what went wrong in its bubble, the one solid
 * act is the first way out, and any other way is the quiet line under it.
 */
export interface LoadingProblem {
  /** What went wrong, as a finished sentence. */
  message: string;
  /** Why, when it is known: `whyOf`'s clause. */
  detail?: string | null;
  /** The ways out. The first is the one a person most likely wants. */
  actions: Array<{ label: string; onClick: () => void; busy?: boolean }>;
}

export function LoadingHome({ problem }: { problem?: LoadingProblem | null } = {}): JSX.Element {
  if (problem) {
    const [first, ...others] = problem.actions;
    return (
      <div role="alert" style={{ position: "fixed", inset: 0, overflow: "auto", background: ground }}>
        <Door lang={readStoredLocale()}
          say={{ key: `problem:${problem.message}`, line: problem.message, note: problem.detail ?? null }}
          act={first ? <button type="button" className="onb-peb onb-peb--lit" disabled={first.busy} aria-busy={first.busy || undefined} onClick={first.onClick}>{first.label}</button> : null}
          quiet={others.map((action) => (
            <button key={action.label} type="button" className="onb-quiet" disabled={action.busy} aria-busy={action.busy || undefined} onClick={action.onClick}>{action.label}</button>
          ))} />
      </div>
    );
  }
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={t(readStoredLocale(), "loading")}
      style={{
        position: "fixed",
        inset: 0,
        background: ground,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Companion size={CREATURE} pressable={false} />
      {/* WAITING IS THE APP'S THREE LIGHTS, NOT A WORD (founder, 2026-12-26,
          of a waiting sentence alone on the saves sheet: "off"; the same
          lights wait after a save and in a chat). REPLACES the spaced-out
          word LOADING under the creature (2026-08-27): the word stays as
          this screen's name for a screen reader, above.

          OUT OF THE FLOW, SO THE CREATURE IS ACTUALLY CENTRED. `.waka-companion`
          is four times the creature so its falloff is not clipped, and it
          occupies that space. A negative margin on the companion slid every
          other caller's neighbour under it (founder: "character is covering
          the text and then the glow is also cut off"); a negative margin on
          the word put the creature 93px below the middle (founder: "I wanted
          the character to be at the very very center"). So what waits under
          it leaves the flow, and hangs off the middle at a distance measured
          from the BODY. */}
      <span className="chat-thinking-dots" aria-hidden="true"
        style={{ position: "absolute", left: 0, right: 0, justifyContent: "center", top: `calc(50% + ${BODY / 2 + 40}px)`, color: "rgba(242,236,225,0.62)" }}>
        <i /><i /><i />
      </span>
    </div>
  );
}
