/**
 * A LIGHT UNDER A POINTER IS NOT LEFT ON BY A FINGER.
 *
 * An iPhone keeps `:hover` on whatever was tapped last until something else is
 * tapped, so a button stayed lit after its press, and where hovering brings
 * something out, the first tap only did that. Some ninety rules said `:hover`
 * bare and a third of them had thought of it. So the build does it for all,
 * now and later: every `:hover` answers only to a pointer that can hover.
 *
 * On a desk nothing changes: the same words, at the same place in the sheet
 * and the same weight, inside `@media (hover: hover)`. What shares a rule with
 * a hover (`:focus-visible`, `:active`) stays outside, for everybody.
 */
interface Node { type: string; name?: string; params?: string; parent?: Node }
interface Rule extends Node { selectors: string[]; clone(over?: object): Rule; after(node: unknown): void; remove(): void }

/** The same selector without its hover, or null when it was only about that. */
export function withoutHover(selector: string): string | null {
  const left = selector.replace(/:hover\s*,\s*/g, '').replace(/,\s*:hover(?=\s*[,)])/g, '');
  return left.includes(':hover') ? null : left;
}

export function hoverForAPointer() {
  const seen = new WeakSet<object>();
  return {
    postcssPlugin: 'waka-hover-for-a-pointer',
    Rule(rule: Rule, { AtRule }: { AtRule: new (of: object) => { append(node: unknown): void } }) {
      if (seen.has(rule) || !rule.selectors.some(one => one.includes(':hover'))) return;
      for (let up = rule.parent; up; up = up.parent) if (up.type === 'atrule' && up.name === 'media' && /hover/.test(up.params ?? '')) return;
      const hovered = rule.selectors.filter(one => one.includes(':hover'));
      const everyone = rule.selectors.flatMap(one => one.includes(':hover') ? withoutHover(one) ?? [] : one);
      const pointer = new AtRule({ name: 'media', params: '(hover: hover)' }), lit = rule.clone({ selectors: hovered });
      seen.add(lit); pointer.append(lit);
      rule.after(pointer);
      if (everyone.length) { seen.add(rule); rule.selectors = everyone; } else rule.remove();
    },
  };
}
