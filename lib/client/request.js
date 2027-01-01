/** Bounded JSON requests that also work on Safari versions without AbortSignal.any.
 * Keep the deadline active through body parsing; always release timers/listeners. */
export async function requestJSON(
  url,
  init = {},
  { timeoutMs = 15000, fetchImpl = fetch } = {},
) {
  const controller = new AbortController();
  const parent = init.signal;
  const cancel = () => controller.abort(parent?.reason);
  if (parent?.aborted) cancel();
  else parent?.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(
    () =>
      controller.abort(
        new DOMException("The request took too long.", "TimeoutError"),
      ),
    timeoutMs,
  );
  try {
    if (controller.signal.aborted) throw controller.signal.reason;
    const response = await fetchImpl(url, {
      ...init,
      signal: controller.signal,
    });
    let data;
    try {
      data = await response.json();
    } catch (error) {
      if (controller.signal.aborted) throw controller.signal.reason;
      throw Error(
        "The service returned an unreadable response. Please try again.",
      );
    }
    if (controller.signal.aborted) throw controller.signal.reason;
    if (!response.ok)
      throw Error(
        typeof data?.error === "string"
          ? data.error
          : "The service is temporarily unavailable. Please try again.",
      );
    return data;
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener("abort", cancel);
  }
}
