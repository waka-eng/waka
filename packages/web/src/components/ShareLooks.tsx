/**
 * TWO CHOICES, FOUR SHORT WORDS (2026-12-28, the second look). The four
 * combinations were four long words, which broke over two lines on a phone.
 * The ground (dark, light) and the shape (square, story) are chosen apart,
 * each word names one thing, and all four stand on one line. The chosen
 * ones are in full ink. REPLACES the four swatches (2026-10-15) and the four
 * combined words that took their place (2026-12-27).
 */
import type { ArtifactAppearance, ArtifactFormat } from "../lib/principle-artifact";
import { t, type SupportedLocale } from "../lib/locales";

export function ShareLooks({ appearance, format, disabled, locale, onChange }: {
  appearance: ArtifactAppearance;
  format: ArtifactFormat;
  disabled?: boolean;
  locale: SupportedLocale;
  onChange: (look: { appearance: ArtifactAppearance; format: ArtifactFormat }) => void;
}) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const choice = (label: string, chosen: boolean, look: { appearance: ArtifactAppearance; format: ArtifactFormat }) => (
    <button key={label} type="button" className="jar-share-look" aria-pressed={chosen} disabled={disabled} onClick={() => onChange(look)}>{label}</button>
  );
  return (
    <div className="jar-share-looks" role="group" aria-label={say("worldShareLook")}>
      <span className="jar-share-look-pair">
        {choice(say("worldShareDark"), appearance === "dark", { appearance: "dark", format })}
        {choice(say("worldShareLight"), appearance === "light", { appearance: "light", format })}
      </span>
      <span className="jar-share-look-pair">
        {choice(say("worldShareLookSquare"), format === "square", { appearance, format: "square" })}
        {choice(say("worldShareLookStory"), format === "portrait", { appearance, format: "portrait" })}
      </span>
    </div>
  );
}
