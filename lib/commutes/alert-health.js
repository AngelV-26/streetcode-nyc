/** Alert publication time need not advance when MTA's advisory set is unchanged.
 * Judge a recently checked snapshot by its successful retrieval time, while
 * retaining publication time for attribution and rejecting future/bad clocks. */
export function alertsRecentlyChecked(alerts, now) {
  if (!alerts || alerts.stale || !Array.isArray(alerts.alerts)) return false;
  const fetched = Number(alerts.fetchedAt) / 1000;
  const published = Number(alerts.timestamp);
  return (
    Number.isFinite(fetched) && fetched > 0 &&
    Number.isFinite(published) && published > 0 &&
    now - fetched <= 180 && fetched - now <= 30 && published - now <= 30
  );
}
