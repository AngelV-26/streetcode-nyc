"use client";

import styles from "./error.module.css";

/** Keep unexpected failures recoverable without exposing internal error details. */
export default function PageError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <main className={styles.recovery}>
      <a className={styles.brand} href="/" aria-label="StreetCode NYC home">
        <span>NYC</span> StreetCode
      </a>
      <section className={styles.message} aria-labelledby="recovery-heading">
        <div className={styles.track} aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <p className={styles.eyebrow}>A moment to reconnect</p>
        <h1 id="recovery-heading">Let’s get you moving again.</h1>
        <p>
          This page hit an unexpected problem. Try loading it again, or open
          subway arrivals to check your next train.
        </p>
        <div className={styles.actions}>
          <button onClick={() => retry()}>
            Try this page again <span aria-hidden="true">↗</span>
          </button>
          <a href="/subway">Open subway arrivals</a>
        </div>
        <p className={styles.help}>
          Still having trouble?{" "}
          <button onClick={() => window.location.reload()}>
            Reload the site
          </button>{" "}
          to get the latest version.
        </p>
      </section>
    </main>
  );
}
