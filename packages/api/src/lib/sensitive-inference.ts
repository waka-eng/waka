/**
 * WHAT WAKA NEVER CONCLUDES ABOUT A PERSON (security review, 2026-12-27).
 *
 * Saves are free text, pictures and voice, and the prompts that read them
 * write statements about who the person is. A line that concludes a person's
 * health, belief, politics or sexuality is sensitive information under
 * Korean law (PIPA art. 23) and a special category under GDPR art. 9: it
 * needs its own consent, and nobody asked for it. So no prompt may make such
 * a conclusion, whatever the saves look like.
 *
 * ONE rule, in ONE place. Every prompt that writes about the person wraps
 * its instruction in `aboutThePerson`, and `queue/person-statement-prompts.test.ts`
 * fails on a prompt that writes about the person without it. The person's
 * own words stay theirs: what they said about themselves may be said back
 * as what they said.
 *
 * This is a rule given to a model, not a guarantee. The one cheap backstop
 * in code is the term gate below, which the save reaction's gates apply the
 * way they apply their other word lists: a listed word may be written only
 * when the save itself says it.
 */

/** The rule, as every person-statement prompt carries it. */
export const SENSITIVE_INFERENCE_RULE = [
  "Sensitive traits: never state, guess, hint at or imply, as your own conclusion, anything about the person's physical or mental health or disability, sexual orientation or sex life, gender identity, political opinions or party, religious or philosophical beliefs, trade-union membership, racial or ethnic origin, genetic or biometric characteristics, or criminal record.",
  "Saving, quoting, reading or asking about such a subject is never evidence of any of them, and neither is a mood, a habit or a taste.",
  "When the person has plainly said such a thing about themselves in their own words, you may repeat it as what they said, in their words, adding nothing to it; never arrive at it from anything else.",
].join(" ");

/** An instruction for a prompt that writes about the person, with the rule. */
export function aboutThePerson(instruction: string): string {
  return `${instruction.trimEnd()}\n${SENSITIVE_INFERENCE_RULE}`;
}

/**
 * Words that name a sensitive trait outright. Deliberately short and
 * unambiguous: a word with an everyday second meaning ("conservative",
 * "보수", "전과", "게이" inside "게이머", "anxious") is left to the rule, because a gate that fires
 * on ordinary speech teaches nothing. Not a classifier.
 */
export const SENSITIVE_TRAIT_TERMS = new RegExp([
  "(?<![\\p{L}\\p{N}'’-])(?:",
  [
    "depress(?:ed|ion|ive)", "anxiety disorder", "bipolar", "adhd", "autis(?:m|tic)", "ocd", "ptsd", "schizophreni[ac]",
    "mental(?:ly)? ill(?:ness)?", "eating disorder",
    "gay", "lesbian", "bisexual", "homosexual", "queer", "transgender", "asexual",
    "christian", "catholic", "protestant", "muslim", "buddhist", "hindu", "jewish", "atheist", "religious",
    "left-wing", "right-wing", "leftist", "far-right", "far-left",
    "union member", "criminal record", "ex-convict",
  ].join("|"),
  ")(?![\\p{L}\\p{N}'’-])",
  "|(?<![가-힣])(?:우울증|조울증|불안장애|공황장애|정신질환|정신병|자폐|장애인|성소수자|동성애|레즈비언|양성애|트랜스젠더",
  "|기독교|개신교|천주교|불교 신자|이슬람|무슬림|무신론|신앙심|극우|극좌|진보 성향|보수 성향|노조원|전과자)",
].join(""), "giu");
