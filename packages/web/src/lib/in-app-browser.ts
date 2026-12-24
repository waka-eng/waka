/**
 * KakaoTalk opens links in its own browser, and Google refuses to sign in
 * there (its "disallowed_useragent" rule for embedded browsers). The cohort
 * link arrives by KakaoTalk (goal `the-week-comes-home`, task C), so the join
 * page leads with email sign-up and, inside KakaoTalk, says how to reach a
 * real browser. KakaoTalk names itself in its user agent as `KAKAOTALK`.
 */
export function insideKakaoTalk(userAgent: string | undefined = typeof navigator === "undefined" ? undefined : navigator.userAgent): boolean {
  return /\bKAKAOTALK\b/i.test(userAgent ?? "");
}
