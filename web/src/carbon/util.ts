let counter = 0;

/** A unique id for labels, tooltips and tab panels (React's useId in the Carbon components). */
export function uid(prefix: string) {
  counter += 1;
  return `${prefix}-${counter}`;
}

/** Joins class names, skipping empty ones. */
export function cx(...names: Array<string | false | null | undefined>) {
  return names.filter(Boolean).join(' ');
}
