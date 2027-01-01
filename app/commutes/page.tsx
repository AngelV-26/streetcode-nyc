"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { StationField, placesFrom } from "../components/JourneyPlanner";
import Badge from "../components/LineBadge";
import { requestJSON } from "../../lib/client/request.js";
import { validateCommute } from "../../lib/commutes/model.js";
import { loadCommuteContext, readLocalCommutes, notificationSupport, preparePushWorker } from "../../lib/commutes/client-state.js";

type Commute = {
  id: string;
  name: string;
  from: string;
  to: string;
  days: number[];
  departureTime: string;
  readyIn: number;
  preferredRoutes: string[];
  enabled: boolean;
  stepFree: boolean;
};
type Ride = {
  kind: string;
  route?: string;
  from: string;
  to: string;
  departure?: number;
  arrival?: number;
};
type Trip = {
  arrival: number;
  transfers: number;
  legs: Ride[];
  advisories: { id: string; title: string; description: string }[];
};
type Check = {
  advisories: { id: string; title: string; description: string }[];
  baseline: Trip | null;
  alternatives: Trip[];
  recommended: (Trip & { savingsMinutes: number }) | null;
  checkedAt: number;
  timestamp: number | null;
  missingFeeds: string[];
  alertsFresh: boolean;
  referenceExpired: boolean;
  accessFresh: boolean;
  reason: string;
  note: string;
};
type Net = {
  stations: { id: string; name: string; routes: string[]; complex: string }[];
  complexes: {
    id: string;
    name: string;
    routes: string[];
    stations: string[];
  }[];
};
const KEY = "streetcode-commutes-v1";
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const clock = (n: number) =>
  new Date(n * 1000).toLocaleTimeString("en-US", {
    timeZone: "America/New_York",
    hour: "numeric",
    minute: "2-digit",
  });
const initial = (): Commute => ({
  id: crypto.randomUUID(),
  name: "Morning commute",
  from: "",
  to: "",
  days: [1, 2, 3, 4, 5],
  departureTime: "08:30",
  readyIn: 5,
  preferredRoutes: [],
  enabled: true,
  stepFree: false,
});
async function api(url: string, init?: RequestInit) {
  return requestJSON(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  }, { timeoutMs: url === "/api/commutes/check" ? 30000 : 15000 });
}

function keyBytes(key: string) {
  const str = atob(key.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(str, (c) => c.charCodeAt(0));
}
function Bell() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M9 21h6" />
    </svg>
  );
}
export default function Commutes() {
  const [network, setNetwork] = useState<Net | null>(null),
    [commutes, setCommutes] = useState<Commute[]>([]),
    [draft, setDraft] = useState<Commute | null>(null),
    [lines, setLines] = useState("");
  const [config, setConfig] = useState<{
      available: boolean;
      monitorRunning: boolean;
      monitorStatus?: string;
      publicKey?: string;
    } | null>(null),
    [subscribed, setSubscribed] = useState(false),
    [permission, setPermission] = useState("default"),
    [supported, setSupported] = useState(false),
    [homeScreen, setHomeScreen] = useState(true),
    [appleMobile, setAppleMobile] = useState(false),
    [workerReady, setWorkerReady] = useState(false),
    [workerError, setWorkerError] = useState(""),
    [browserSubscribed, setBrowserSubscribed] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false),
    [loaded, setLoaded] = useState(false),
    [deviceReady, setDeviceReady] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [active, setActive] = useState(""),
    [result, setResult] = useState<Check | null>(null),
    [checking, setChecking] = useState(false),
    [now, setNow] = useState(0),
    [retry, setRetry] = useState(0);
  const request = useRef<AbortController | null>(null),
    runId = useRef(0),
    pushWorker = useRef<ServiceWorkerRegistration | null>(null);
  const places = useMemo(() => (network ? placesFrom(network) : []), [network]);
  const placeOf = (id: string) =>
    places.find(
      (p) => p.complex === network?.stations.find((s) => s.id === id)?.complex,
    );
  const nameOf = (id: string) =>
    network?.stations.find((s) => s.id === id)?.name || id;
  useEffect(() => {
    let alive = true;
    const abort = new AbortController();
    setError("");
    setLoaded(false);
    setDeviceReady(false);
    const capabilities = notificationSupport({
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      maxTouchPoints: navigator.maxTouchPoints,
      standalone: matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true,
      secure: window.isSecureContext,
      serviceWorker: "serviceWorker" in navigator,
      pushManager: "PushManager" in window,
      notification: "Notification" in window,
    });
    setSupported(capabilities.supported);
    setAppleMobile(capabilities.appleMobile);
    setHomeScreen(capabilities.homeScreen);
    setPermission(
      "Notification" in window ? Notification.permission : "unsupported",
    );
    loadCommuteContext(api, abort.signal)
      .then(({ network: net, config: cfg, device, deviceReady: ready }) => {
        if (!alive) return;
        setNetwork(net);
        setConfig(cfg);
        setDeviceReady(ready);
        setSubscribed(device.subscribed);
        if (!ready) setError("Notification settings couldn’t be loaded. You can check your saved trips, but retry before changing settings.");
        let saved: Commute[] = [];
        try {
          const recovered = readLocalCommutes(localStorage.getItem(KEY), net);
          saved = recovered.commutes;
          if (recovered.hadInvalid) setMessage("Some saved settings could not be read. Your other valid commutes are still available.");
        } catch {
          setMessage("Browser storage is unavailable. Locally saved trips could not be read.");
        }
        if (device.subscribed) {
          saved = device.commutes;
          try {
            localStorage.setItem(KEY, JSON.stringify(saved));
          } catch {}
        }
        setCommutes(saved);
        setLoaded(true);
        const query = new URLSearchParams(location.search);
        const from = query.get("from"),
          to = query.get("to");
        if (
          from &&
          to &&
          net.stations.some((s: any) => s.id === from) &&
          net.stations.some((s: any) => s.id === to)
        ) {
          const d = initial();
          d.from = from;
          d.to = to;
          d.preferredRoutes = (query.get("lines") || "")
            .split(",")
            .filter(Boolean);
          d.stepFree = query.get("stepFree") === "1";
          d.readyIn = Math.min(
            30,
            Math.max(1, Number(query.get("readyIn")) || 5),
          );
          setDraft(d);
          setLines(d.preferredRoutes.join(", "));
          history.replaceState(null, "", "/commutes");
        } else if (
          query.get("open") &&
          saved.some((c) => c.id === query.get("open"))
        ) {
          setActive(query.get("open")!);
          setMessage(
            "Open this commute and check the latest trains before changing your route.",
          );
        }
      })
      .catch((e) => {
        if (alive && e.name !== "AbortError")
          setError("We couldn’t load your commute settings. Please try again.");
      });
    return () => {
      alive = false;
      abort.abort();
      request.current?.abort();
    };
  }, [retry]);
  useEffect(() => {
    if (!supported || !homeScreen) return;
    let alive = true;
    setWorkerReady(false);
    setWorkerError("");
    preparePushWorker(navigator.serviceWorker)
      .then(async (registration: ServiceWorkerRegistration) => {
        const subscription = await registration.pushManager.getSubscription();
        if (!alive) return;
        pushWorker.current = registration;
        setWorkerReady(true);
        setBrowserSubscribed(!!subscription);
      })
      .catch((e: Error) => { if (alive) setWorkerError(e.message); });
    return () => { alive = false; };
  }, [supported, homeScreen, retry]);
  useEffect(() => {
    setNow(Date.now() / 1000);
    const t = setInterval(() => setNow(Date.now() / 1000), 10000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    let pending = false;
    const abort = new AbortController();
    async function refreshHealth() {
      if (pending || document.visibilityState === "hidden") return;
      pending = true;
      try {
        const latest = await api("/api/commutes/config", {
          signal: abort.signal,
        });
        if (!abort.signal.aborted) setConfig(latest);
      } catch {
        if (!abort.signal.aborted)
          setConfig((previous) =>
            previous ? { ...previous, monitorRunning: false } : null,
          );
      } finally {
        pending = false;
      }
      if (!abort.signal.aborted)
        setPermission(
          "Notification" in window ? Notification.permission : "unsupported",
        );
      if (!abort.signal.aborted && pushWorker.current) {
        try {
          const subscription = await pushWorker.current.pushManager.getSubscription();
          if (!abort.signal.aborted) setBrowserSubscribed(!!subscription);
        } catch { /* A later retry can recover the browser's subscription state. */ }
      }
    }
    const timer = setInterval(refreshHealth, 60000);
    document.addEventListener("visibilitychange", refreshHealth);
    return () => {
      abort.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshHealth);
    };
  }, [loaded]);
  function clearCheck() {
    request.current?.abort();
    runId.current++;
    setChecking(false);
    setResult(null);
  }
  function edit(c?: Commute) {
    clearCheck();
    setDraft(c ? { ...c } : initial());
    setLines(c?.preferredRoutes.join(", ") || "");
    setError("");
    setMessage("");
  }
  async function persist(next: Commute[]) {
    if (!deviceReady) throw Error("Retry loading notification settings before changing your saved commutes.");
    if (subscribed)
      await api("/api/commutes/device", {
        method: "POST",
        body: JSON.stringify({ commutes: next }),
      });
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      if (!subscribed)
        throw Error(
          "This browser couldn’t save your commute. Check private browsing or storage settings.",
        );
    }
    setCommutes(next);
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!network || !draft) return;
    setBusy(true);
    setError("");
    try {
      const clean = validateCommute(
        {
          ...draft,
          preferredRoutes: lines
            .split(/[ ,]+/)
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean),
        },
        network,
      );
      const same = commutes.some((c) => c.id === clean.id);
      if (!same && commutes.length >= 5)
        throw Error("You can save up to five commutes.");
      const next = same
        ? commutes.map((c) => (c.id === clean.id ? clean : c))
        : [...commutes, clean];
      await persist(next);
      clearCheck();
      setDraft(null);
      setMessage(
        `${clean.name} is saved. Check your options whenever you’re ready.`,
      );
      setResult(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(c: Commute) {
    setBusy(true);
    setError("");
    try {
      await persist(commutes.filter((x) => x.id !== c.id));
      if (active === c.id) {
        setActive("");
        clearCheck();
      }
      setMessage(`${c.name} was removed.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function toggle(c: Commute) {
    setBusy(true);
    setError("");
    try {
      await persist(
        commutes.map((x) =>
          x.id === c.id ? { ...x, enabled: !x.enabled } : x,
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function check(c: Commute) {
    request.current?.abort();
    const abort = new AbortController();
    request.current = abort;
    const version = ++runId.current;
    setActive(c.id);
    setChecking(true);
    setError("");
    setResult(null);
    try {
      const data = await api("/api/commutes/check", {
        method: "POST",
        body: JSON.stringify(c),
        signal: abort.signal,
      });
      if (version === runId.current) setResult(data);
    } catch (e) {
      if (version === runId.current && (e as Error).name !== "AbortError")
        setError("We couldn’t refresh your route. Please try again shortly.");
    } finally {
      if (version === runId.current) setChecking(false);
    }
  }
  async function enable() {
    if (!config?.publicKey || !pushWorker.current || !workerReady) return;
    setBusy(true);
    setError("");
    try {
      // Permission must be requested directly from the rider's button tap on iOS.
      const granted = await Notification.requestPermission();
      setPermission(granted);
      if (granted !== "granted")
        throw Error(
          "Notifications weren’t allowed. You can still save commutes and check routes here.",
        );
      const reg = pushWorker.current;
      let existing = await reg.pushManager.getSubscription();
      // If the ownership cookie was cleared, the old browser endpoint may still
      // belong to its old record. Rotate that endpoint instead of transferring
      // another device's server record by endpoint alone.
      if (existing && !subscribed) {
        await existing.unsubscribe();
        existing = null;
      }
      const subscription = existing ||
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes(config.publicKey),
        }));
      await api("/api/commutes/device", {
        method: "POST",
        body: JSON.stringify({ commutes, subscription: subscription.toJSON() }),
      });
      setSubscribed(true);
      setBrowserSubscribed(true);
      setMessage(
        "Notifications are on for this device. We’ll check only during your selected commute hours.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function disable() {
    setBusy(true);
    setError("");
    try {
      await api("/api/commutes/device", { method: "DELETE" });
      setSubscribed(false);
      const reg = "serviceWorker" in navigator
        ? await navigator.serviceWorker.getRegistration("/")
        : null;
      await (await reg?.pushManager.getSubscription())?.unsubscribe();
      setBrowserSubscribed(false);
      setMessage(
        "Notifications are off. Your saved commutes stay on this device.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function testPush() {
    setBusy(true);
    setError("");
    try {
      await api("/api/commutes/test", { method: "POST" });
      setMessage(
        "Test sent to your notification service. Check your device notifications. Delivery may take a moment.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const chosen = commutes.find((c) => c.id === active);
  const stale =
    !!result &&
    (now - result.checkedAt > 90 ||
      (result.timestamp != null && now - result.timestamp > 90));
  let readiness = "A heads-up when your commute needs attention. Checks run only during your chosen commute windows.";
  if (!deviceReady && loaded)
    readiness = "Your notification settings are temporarily unavailable. Saved route checks still work; retry before changing notification or commute settings.";
  else if (!homeScreen)
    readiness = "Install StreetCode on your iPhone or iPad first, then open its Home Screen icon to enable alerts.";
  else if (!supported)
    readiness = appleMobile
      ? "Notifications need iOS or iPadOS 16.4 or later and the Home Screen app. Your saved routes still work here."
      : "This browser doesn’t support web notifications. Your saved routes still work here.";
  else if (!config?.available)
    readiness = "Background alerts aren’t available on this site right now. Saved commutes and live comparisons still work.";
  else if (!config.monitorRunning)
    readiness = "Background checks are currently paused. You can still check your route here.";
  else if (permission === "denied")
    readiness = "Notifications are blocked in your browser settings. You can change that in your device settings.";
  else if (subscribed && browserSubscribed === false)
    readiness = "Your saved settings are here, but this device’s notification connection needs restoring.";
  else if (subscribed)
    readiness = "You’re all set. We’ll notify this device when MTA posts an advisory relevant to a route in your commute.";
  function tripCard(trip: Trip, label: string, baseline?: Trip | null) {
    const delta = baseline
      ? Math.round((baseline.arrival - trip.arrival) / 60)
      : 0;
    return (
      <article className="commute-option" key={label}>
        <div className="commute-option-top">
          <span className="eyebrow">{label}</span>
          {baseline && (
            <span className="time-difference">
              {delta > 0
                ? `About ${delta} min earlier`
                : delta < 0
                  ? `About ${-delta} min later`
                  : "Similar arrival time"}
            </span>
          )}
        </div>
        <div className="commute-time">
          <strong>
            {Math.max(0, Math.ceil((trip.arrival - result!.checkedAt) / 60))}
            <small> min</small>
          </strong>
          <span>
            Arrive about <b>{clock(trip.arrival)}</b> ET
          </span>
        </div>
        <div className="badges">
          {trip.legs
            .filter((l) => l.kind === "ride")
            .map((l, i) => (
              <Badge key={i} route={l.route!} />
            ))}
        </div>
        <p>
          {trip.transfers
            ? `${trip.transfers} train ${trip.transfers === 1 ? "change" : "changes"}`
            : "No train changes"}{" "}
          · Waiting and transfers included
        </p>
        <details>
          <summary>See trip steps</summary>
          <ol className="commute-steps">
            {trip.legs.map((l, i) => (
              <li key={i}>
                {l.kind === "ride" ? (
                  <>
                    <b>Take the {l.route}</b>
                    <span>
                      {nameOf(l.from)} to {nameOf(l.to)}
                    </span>
                    {l.departure && (
                      <small>Departs about {clock(l.departure)} ET</small>
                    )}
                  </>
                ) : (
                  <>
                    <b>Change platforms</b>
                    <span>
                      {nameOf(l.from)} to {nameOf(l.to)}
                    </span>
                  </>
                )}
              </li>
            ))}
          </ol>
        </details>
        {!!trip.advisories.length && (
          <details className="commute-advisories">
            <summary>
              {trip.advisories.length} MTA{" "}
              {trip.advisories.length === 1 ? "advisory" : "advisories"} on this
              route
            </summary>
            {trip.advisories.map((a) => (
              <div key={a.id}>
                <b>{a.title}</b>
                <p>{a.description}</p>
              </div>
            ))}
          </details>
        )}
        {!trip.advisories.length && result?.alertsFresh && (
          <small className="commute-clear">
            No matching MTA advisory found. Service can still change.
          </small>
        )}
      </article>
    );
  }
  return (
    <>
      <a href="#my-commutes" className="skip-link">
        Skip to your commutes
      </a>
      <header className="workspace-header">
        <a className="brand" href="/">
          <span className="brand-icon"><img src="/favicon.svg" alt="" width="44" height="44" /></span>
          <span>
            StreetCode <em>NYC</em>
          </span>
        </a>
        <nav aria-label="Main navigation">
          <a href="/subway#planner">Plan a trip</a>
          <a href="/subway#live-stations">Live arrivals</a>
          <a href="/commutes" aria-current="page">
            My commutes
          </a>
        </nav>
        <span className="city">A LITTLE LESS GUESSWORK</span>
      </header>
      <main className="commutes-main" id="my-commutes">
        <section className="commutes-welcome">
          <div>
            <span className="eyebrow">YOUR EVERYDAY JOURNEYS</span>
            <h1>
              A familiar trip.
              <br />
              <span>A little more peace of mind.</span>
            </h1>
            <p>
              Save the places you go. See what’s changed before you head out.
            </p>
          </div>
          <div className="commute-ticket">
            <span className="ticket-station">YOU ARE HERE</span>
            <div className="ticket-track">
              <span>A</span>
              <i />
              <span>B</span>
            </div>
            <b>Your route, with a heads-up.</b>
            <small>Official MTA alerts · Live route comparisons</small>
          </div>
        </section>
        <section
          className="notification-panel"
          aria-label="Commute notifications"
        >
          <span className="bell-circle">
            <Bell />
          </span>
          <div>
            <h2>
              {subscribed
                ? "Your commute, watched."
                : "Let us give you a heads-up."}
            </h2>
            <p>{readiness}</p>
            {appleMobile && !homeScreen && (
              <div className="notification-install">
                <h3>Keep StreetCode on your Home Screen</h3>
                <ol>
                  <li>Open this page in Safari and tap <strong>Share</strong>.</li>
                  <li>Choose <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</li>
                  <li>Open the new <strong>StreetCode NYC</strong> icon and go to <strong>My commutes</strong>.</li>
                  <li>Save your trip there, tap <strong>Turn on notifications</strong>, then <strong>Allow</strong>.</li>
                </ol>
                <p>Requires iOS or iPadOS 16.4 or later. The installed app can have separate storage from Safari, so you may need to save your commute again.</p>
              </div>
            )}
            {supported && homeScreen && !workerReady && (
              <p className={workerError ? "warning" : "commute-muted"}>
                {workerError || "Preparing notifications on this device…"}
              </p>
            )}
            {permission === "denied" && homeScreen && (
              <p className="notification-help">
                {appleMobile
                  ? "Open Settings → Notifications → StreetCode NYC and turn on Allow Notifications. Also check your Focus settings. Then return here."
                  : "Open this site’s notification permission in your browser settings, allow notifications, then return here."}
              </p>
            )}
            {config?.monitorRunning &&
              ["feed-unavailable", "delivery-errors"].includes(
                config.monitorStatus || "",
              ) && (
                <p className="warning">
                  {config.monitorStatus === "feed-unavailable"
                    ? "MTA alerts could not be refreshed on the last background check. We’ll try again on the next check."
                    : "The last background check had a notification delivery problem. Use Send a test to check this device."}
                </p>
              )}
            {subscribed && permission !== "granted" && (
              <p className="warning">
                Your device is not allowing notifications. Review its
                notification settings.
              </p>
            )}
            <small>
              No account needed. Settings belong to this browser or Home Screen
              installation. Clearing its data can remove access to them.
              Scheduled cleanup removes server records after 90 days without
              saving settings.
            </small>
            {!commutes.length && loaded && (
              <p className="notification-help">Save your first commute below to choose which alerts you receive.</p>
            )}
          </div>
          <div className="notification-actions">
            {workerError && (
              <button className="commute-secondary" disabled={busy} onClick={() => setRetry((n) => n + 1)}>
                Retry notification setup
              </button>
            )}
            {!deviceReady && loaded ? (
              <button className="commute-secondary" disabled={busy} onClick={() => setRetry((n) => n + 1)}>Retry notification settings</button>
            ) : subscribed ? (
              <>
                {(browserSubscribed === false || permission === "default") && (
                  <button
                    className="commute-primary"
                    disabled={busy || !deviceReady || !workerReady || !config?.available || permission === "denied"}
                    onClick={enable}
                  >
                    Reconnect notifications
                  </button>
                )}
                <button
                  className="commute-secondary"
                  disabled={busy || !deviceReady || !config?.available || browserSubscribed !== true || permission !== "granted"}
                  onClick={testPush}
                >
                  Send a test
                </button>
                <button
                  className="text-button"
                  disabled={busy || !deviceReady}
                  onClick={disable}
                >
                  Turn off notifications
                </button>
              </>
            ) : (
              <button
                className="commute-primary"
                disabled={
                  busy ||
                  !loaded ||
                  !deviceReady ||
                  !commutes.length ||
                  !config?.available ||
                  !config.monitorRunning ||
                  !supported ||
                  !homeScreen ||
                  !workerReady ||
                  permission === "denied"
                }
                onClick={enable}
              >
                {busy ? "One moment…" : "Turn on notifications"}
              </button>
            )}
          </div>
        </section>
        {message && (
          <p className="commute-message" role="status">
            {message}
          </p>
        )}
        {error && (
          <div className="warning" role="alert">
            {error}
            {(!loaded || !deviceReady) && (
              <button onClick={() => setRetry((n) => n + 1)}>Try again</button>
            )}
          </div>
        )}
        <div className="commutes-section-heading">
          <div>
            <span className="eyebrow">MADE FOR YOUR ROUTINE</span>
            <h2>Your saved commutes</h2>
            <p>
              All times are New York time. Alerts run from 15 minutes before to
              30 minutes after departure.
            </p>
          </div>
          <button
            className="commute-secondary"
            disabled={!loaded || !deviceReady || busy || commutes.length >= 5}
            onClick={() => edit()}
          >
            + Add a commute
          </button>
        </div>
        {!loaded && !error && <p role="status">Getting your commutes ready…</p>}
        {loaded && !commutes.length && !draft && (
          <section className="commute-empty">
            <div className="empty-ticket">
              A <span>······</span> B
            </div>
            <h3>Where does your day take you?</h3>
            <p>
              Work, class, or the trip home. Save a journey once and make the
              next one easier.
            </p>
            <button className="commute-primary" disabled={!deviceReady} onClick={() => edit()}>
              Save your first commute
            </button>
            <a href="/subway#planner">Plan a trip first</a>
          </section>
        )}
        {draft && (
          <section className="commute-editor">
            <div className="commutes-section-heading">
              <h2>
                {commutes.some((c) => c.id === draft.id)
                  ? "Make it yours"
                  : "Let’s save your trip"}
              </h2>
              <button
                className="text-button"
                onClick={() => setDraft(null)}
                disabled={busy}
              >
                Cancel
              </button>
            </div>
            <form onSubmit={save}>
              <label className="commute-label">
                Give it a name
                <input
                  value={draft.name}
                  maxLength={50}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  required
                  placeholder="Work, class, heading home…"
                />
              </label>
              <div className="commute-form-grid">
                <StationField
                  label="From"
                  value={placeOf(draft.from)}
                  stations={places}
                  onSelect={(id) => setDraft({ ...draft, from: id })}
                />
                <StationField
                  label="To"
                  value={placeOf(draft.to)}
                  stations={places}
                  onSelect={(id) => setDraft({ ...draft, to: id })}
                />
              </div>
              <div className="commute-form-grid">
                <label className="commute-label">
                  Usual departure time <span>New York time</span>
                  <input
                    type="time"
                    value={draft.departureTime}
                    onChange={(e) =>
                      setDraft({ ...draft, departureTime: e.target.value })
                    }
                    required
                  />
                </label>
                <label className="commute-label">
                  Time to reach the platform
                  <select
                    value={draft.readyIn}
                    onChange={(e) =>
                      setDraft({ ...draft, readyIn: Number(e.target.value) })
                    }
                  >
                    {[1, 3, 5, 10, 15, 20, 30].map((n) => (
                      <option key={n} value={n}>
                        {n} {n === 1 ? "minute" : "minutes"}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <fieldset className="commute-days">
                <legend>Which days?</legend>
                {DAYS.map((d, i) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={draft.days.includes(i)}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        days: draft.days.includes(i)
                          ? draft.days.filter((x) => x !== i)
                          : [...draft.days, i],
                      })
                    }
                  >
                    {d}
                  </button>
                ))}
              </fieldset>
              <label className="commute-label">
                Usual subway lines <span>Optional · separated by commas</span>
                <input
                  value={lines}
                  maxLength={30}
                  onChange={(e) => setLines(e.target.value)}
                  placeholder="For example: D, A"
                />
                <small>
                  We’ll compare trips using these lines with other routes. Leave
                  blank to use the quickest available trip as your starting
                  point.
                </small>
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={draft.stepFree}
                  onChange={(e) =>
                    setDraft({ ...draft, stepFree: e.target.checked })
                  }
                />
                <span>
                  Check step-free stations
                  <small>
                    Uses reported ADA elevator status. It cannot guarantee an
                    accessible path through each station.
                  </small>
                </span>
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(e) =>
                    setDraft({ ...draft, enabled: e.target.checked })
                  }
                />
                <span>
                  Watch during my commute hours
                  <small>
                    Background alerts also need notifications turned on for this
                    device.
                  </small>
                </span>
              </label>
              <button
                className="commute-primary"
                disabled={busy || !deviceReady || !draft.from || !draft.to}
                type="submit"
              >
                {busy ? "Saving…" : "Save commute"}
              </button>
            </form>
          </section>
        )}
        <div className="commute-grid">
          {commutes.map((c) => (
            <article
              className={"commute-card" + (active === c.id ? " selected" : "")}
              key={c.id}
            >
              <div className="commute-card-top">
                <h3>{c.name}</h3>
                <span className={"watch-status " + (c.enabled ? "on" : "")}>
                  {!c.enabled
                    ? "Paused"
                    : subscribed && config?.monitorRunning
                      ? "Watching at your time"
                      : "Saved on this device"}
                </span>
              </div>
              <div className="commute-stations">
                <p>
                  <span className="endpoint-dot start">A</span>
                  {placeOf(c.from)?.name || nameOf(c.from)}
                </p>
                <p>
                  <span className="endpoint-dot end">B</span>
                  {placeOf(c.to)?.name || nameOf(c.to)}
                </p>
              </div>
              <div className="badges">
                {c.preferredRoutes.length ? (
                  c.preferredRoutes.map((r) => <Badge key={r} route={r} />)
                ) : (
                  <span className="commute-muted">
                    Compare all available lines
                  </span>
                )}
              </div>
              <p className="commute-schedule">
                {c.days.map((d) => DAYS[d]).join(", ")} · {c.departureTime} ET
              </p>
              <button
                className="commute-primary"
                onClick={() => check(c)}
                disabled={checking || busy}
              >
                {checking && active === c.id
                  ? "Checking your options…"
                  : "Check my route now"}
              </button>
              <div className="commute-card-tools">
                <button
                  disabled={busy || !deviceReady}
                  onClick={() => edit(c)}
                  aria-label={"Edit " + c.name}
                >
                  Edit
                </button>
                <button
                  disabled={busy || !deviceReady}
                  onClick={() => toggle(c)}
                  aria-label={(c.enabled ? "Pause " : "Resume ") + c.name}
                >
                  {c.enabled ? "Pause alerts" : "Resume alerts"}
                </button>
                <button
                  disabled={busy || !deviceReady}
                  onClick={() => remove(c)}
                  aria-label={"Remove " + c.name}
                >
                  Remove
                </button>
              </div>
            </article>
          ))}
        </div>
        {active && chosen && (
          <section
            className="commute-comparison"
            aria-live="polite"
            aria-busy={checking}
          >
            <div className="commutes-section-heading">
              <div>
                <span className="eyebrow">BEFORE YOU HEAD OUT</span>
                <h2>{chosen.name}: your options</h2>
              </div>
              {result && <span>Checked {clock(result.checkedAt)} ET</span>}
            </div>
            {checking && (
              <p>
                Checking live trains and matching MTA advisories to your trip…
              </p>
            )}
            {!checking && !result && (
              <button
                className="commute-secondary"
                onClick={() => check(chosen)}
              >
                Check the latest options
              </button>
            )}
            {result && (
              <>
                <p>{result.note}</p>
                {stale && (
                  <p className="warning">
                    These predictions need a fresh check. Refresh before
                    changing your route.
                  </p>
                )}
                {(!result.alertsFresh ||
                  result.missingFeeds.length > 0 ||
                  !result.accessFresh ||
                  result.referenceExpired) && (
                  <p className="warning">
                    Some information is unavailable or needs updating. We’re
                    showing available options, but won’t recommend switching.
                    {result.referenceExpired
                      ? " The station and transfer reference needs refreshing."
                      : ""}
                    {!result.alertsFresh
                      ? " MTA alerts could not be refreshed."
                      : ""}
                    {result.missingFeeds.length > 0
                      ? " Some train feeds are missing."
                      : ""}
                  </p>
                )}
                {result.recommended && !stale ? (
                  <div className="commute-recommendation">
                    <span className="eyebrow">WORTH A LOOK</span>
                    <h3>
                      Another route may get you there about{" "}
                      {result.recommended.savingsMinutes} minutes earlier.
                    </h3>
                    <p>
                      Based on fresh predictions and no matching official
                      advisory on that alternative. Check the steps before
                      switching.
                    </p>
                  </div>
                ) : (
                  result.baseline && (
                    <p className="commute-neutral">
                      {stale
                        ? "Refresh to compare these trips again."
                        : result.reason === "incomplete-data"
                          ? "We need fresher information before recommending a change."
                          : "There isn’t a clearly better route to recommend right now."}
                    </p>
                  )
                )}
                {!result.baseline && !!result.advisories?.length && (
                  <div className="warning">
                    <b>MTA advisories for your saved lines</b>
                    {result.advisories.map((a) => (
                      <details key={a.id}>
                        <summary>{a.title}</summary>
                        <p>{a.description}</p>
                      </details>
                    ))}
                    <p>
                      Without a live itinerary, we can only match saved lines
                      and endpoint stations.
                    </p>
                  </div>
                )}
                <div className="commute-options">
                  {result.baseline ? (
                    tripCard(
                      result.baseline,
                      chosen.preferredRoutes.length
                        ? "Your usual lines"
                        : "Quickest trip found",
                    )
                  ) : (
                    <div className="commute-option">
                      <h3>No live trip found for your usual route.</h3>
                      <p>
                        This doesn’t prove service has stopped. The feed may be
                        incomplete or your trip may extend beyond the next hour.
                      </p>
                    </div>
                  )}
                  {result.alternatives.map((o, i) =>
                    tripCard(o, `Alternative ${i + 1}`, result.baseline),
                  )}
                </div>
                {!result.alternatives.length && (
                  <p className="commute-muted">
                    No different live route was found within the next hour.
                  </p>
                )}
                <button
                  className="commute-secondary"
                  disabled={checking}
                  onClick={() => check(chosen)}
                >
                  Refresh comparison
                </button>
                <a
                  className="commute-mta-link"
                  href="https://www.mta.info"
                  target="_blank"
                  rel="noreferrer"
                >
                  Check official MTA travel information
                </a>
              </>
            )}
          </section>
        )}
        <section className="commute-faq">
          <h2>A few things to know</h2>
          <details>
            <summary>Will alerts work when StreetCode is closed?</summary>
            <p>
              Yes, after you enable notifications on this device. On iPhone and
              iPad, use the app installed on your Home Screen. Each device needs
              its own setup. After enabling, choose Send a test, leave the app,
              and check Notification Center. Focus, notification settings and
              your connection can affect when an alert appears.
            </p>
          </details>
          <details>
            <summary>Will StreetCode tell me about every delay?</summary>
            <p>
              We use official MTA advisories and train predictions, so we can
              only report what those feeds provide. Some advisories are broad.
              We don’t predict incidents before MTA reports them, and
              notifications can be delayed by your device or network.
            </p>
          </details>
          <details>
            <summary>When will I receive an alert?</summary>
            <p>
              Only during your chosen commute window, when a relevant official
              advisory is found. Duplicate notices are suppressed and there is
              at least 15 minutes between commute notifications. We don’t track
              your location or assume you’ve boarded a train.
            </p>
          </details>
          <details>
            <summary>What is saved, and where?</summary>
            <p>
              Your commutes stay in this browser. Turning on notifications also
              saves your routes, schedule and push subscription on the server.
              No email or continuous location is collected. Turn off
              notifications to delete that server record. Scheduled cleanup
              removes server records after 90 days without saving settings;
              removing a commute deletes it from your saved list.
            </p>
          </details>
          <details>
            <summary>Why not always take the fastest option?</summary>
            <p>
              A small difference can disappear as predictions change. We
              recommend a switch only when a different route is at least five
              minutes earlier, all required data checks pass, and no matching
              advisory is found on that alternative. Times include waiting and
              station transfers, not street walking or entrance navigation.
            </p>
          </details>
        </section>
      </main>
      <footer className="commute-footer">
        StreetCode NYC · Built for the everyday rider. Independent of the MTA.
      </footer>
    </>
  );
}
