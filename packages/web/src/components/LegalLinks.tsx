import type { RefObject } from "react";
import { t, type SupportedLocale } from "../lib/locales";

/** Matches `CURRENT_TERMS_VERSION` / `CURRENT_PRIVACY_VERSION` in `@waka/api`. */
export const LEGAL_TERMS_VERSION = "2027-01-02";
export const LEGAL_PRIVACY_VERSION = "2027-01-02";

export const legalPaths = {
  terms: "/legal/terms",
  privacy: "/legal/privacy",
} as const;

export function LegalLinks({ current, locale }: { current?: keyof typeof legalPaths; locale: SupportedLocale }) {
  return (
    <nav className="waka-legal-links" aria-label={t(locale, "legalNavigationLabel")} lang={locale}>
      <a href={legalPaths.terms} aria-current={current === "terms" ? "page" : undefined}>{t(locale, "legalTermsLink")}</a>
      <a href={legalPaths.privacy} aria-current={current === "privacy" ? "page" : undefined}>{t(locale, "legalPrivacyLink")}</a>
    </nav>
  );
}

/** Explicit agreement to Terms & Privacy Policy and 18+ confirmation required
    before creating a new account (never shown on returning sign-in). */
export function LegalConsent({
  locale,
  checked,
  onChange,
  error,
  inputRef,
  showLinks = true,
}: {
  locale: SupportedLocale;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string | null;
  inputRef?: RefObject<HTMLInputElement>;
  showLinks?: boolean;
}): JSX.Element {
  return (
    <div className="waka-legal-consent-group">
      <label className="waka-legal-consent" lang={locale}>
        <input
          ref={inputRef}
          className="waka-legal-consent__input"
          type="checkbox"
          name="legalAccepted"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "signup-legal-error signup-legal-ai-note" : "signup-legal-ai-note"}
        />
        <span className="waka-legal-consent__text">{t(locale, "signupLegalAgree")}</span>
      </label>
      <p id="signup-legal-ai-note" className="waka-legal-consent__note" lang={locale}>
        {t(locale, "signupLegalAiDisclosure")}
      </p>
      {error ? (
        <span id="signup-legal-error" className="field-error waka-legal-consent__error" role="alert">
          {error}
        </span>
      ) : null}
      {showLinks ? <LegalLinks locale={locale} /> : null}
    </div>
  );
}
