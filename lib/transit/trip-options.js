/** Identify the route pattern, not its changing rank, train ID or countdown. */
export function tripOptionKey(option) {
  return (option?.legs || []).map((leg) =>
    [leg.kind, leg.route || "", leg.from, leg.to].join(":"),
  ).join("|");
}
export function refreshedOptionIndex(options, selectedKey) {
  if (!selectedKey) return 0;
  const index = options.findIndex((option) => tripOptionKey(option) === selectedKey);
  return index < 0 ? 0 : index;
}
