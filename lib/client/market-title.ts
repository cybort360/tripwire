/** Titles assembled from an event and outcome keep both visible, on separate lines. */
export function marketTitleParts(title: string): { event: string; outcome: string | null } {
  const separator = title.lastIndexOf(": ");
  if (separator < 1 || separator >= title.length - 2) return { event: title, outcome: null };
  return { event: title.slice(0, separator), outcome: title.slice(separator + 2) };
}
