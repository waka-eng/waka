/**
 * FOUR LOOKS, AS WORDS (audit SHARE-02, 2026-12-27). They were four small
 * unlabeled swatches, named only on hover, which a phone does not have: a
 * control that does not say what it does (Law 1). Each is its own name now
 * ("Dark · Square"), the chosen one in full ink and the rest quiet, and the
 * picture above is what shows the look. The history below is why there are
 * four and why they are one press each.
 *
 * FOUR LOOKS, SHOWN RATHER THAN NAMED (2026-10-15, replaced as above).
 *
 * The share sheet asked for a size from one dropdown and a style from
 * another — two form fields to answer one question, "what will it look
 * like", and the answer was two words that had to be imagined. Every card
 * product people actually post from shows the options as small versions of
 * themselves: the shape is the size and the colour is the style, and the
 * choice is one press.
 *
 * So: dark square, light square, dark story, light story. Each swatch is
 * drawn at the card's own proportions in the card's own ground, and its name
 * is spoken to assistive technology and shown on hover. The chosen one is
 * the one in full light — the press earns the light, as everywhere else.
 */
import type { ArtifactAppearance, ArtifactFormat } from "../lib/principle-artifact";
import { t, type SupportedLocale } from "../lib/locales";

const LOOKS: Array<{ appearance: ArtifactAppearance; format: ArtifactFormat }> = [
  { appearance: "dark", format: "square" },
  { appearance: "light", format: "square" },
  { appearance: "dark", format: "portrait" },
  { appearance: "light", format: "portrait" },
];

export function ShareLooks({ appearance, format, disabled, locale, onChange }: {
  appearance: ArtifactAppearance;
  format: ArtifactFormat;
  disabled?: boolean;
  locale: SupportedLocale;
  onChange: (look: { appearance: ArtifactAppearance; format: ArtifactFormat }) => void;
}) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  return (
    <div className="jar-share-looks" role="group" aria-label={say("worldShareLook")}>
      {LOOKS.map((look) => {
        const chosen = look.appearance === appearance && look.format === format;
        const label = `${say(look.appearance === "dark" ? "worldShareDark" : "worldShareLight")} · ${say(look.format === "square" ? "worldShareLookSquare" : "worldShareLookStory")}`;
        return (
          <button
            key={`${look.appearance}-${look.format}`}
            type="button"
            className="jar-share-look"
            aria-pressed={chosen}
            disabled={disabled}
            onClick={() => onChange(look)}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
