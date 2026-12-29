/**
 * WHERE A REPORT MAY BE MADE AND KEPT. Not in production: the privacy policy has
 * to say first that WAKA keeps reports (docs/goals/a-report-about-me.md, step 5),
 * and until then its addresses answer as if they were not there.
 *
 * NO VARIABLE OPENS IT. It opens by changing this file in the same change as the
 * policy, so the two cannot come apart, and no deploy setting can do it alone. A
 * stage it does not know is closed too.
 */
export function reportsOpen(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  const stage = env.WAKA_STAGE;
  if (stage === undefined) return !env.SST_RESOURCE_App && env.NODE_ENV !== 'production';
  return ['development', 'dev', 'local', 'test'].includes(stage);
}
