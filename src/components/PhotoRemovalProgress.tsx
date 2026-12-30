"use client";
import { useEffect, useState } from "react";
import styles from "./PhotoRemovalProgress.module.css";

/** Indeterminate feedback only: the provider does not report percentage progress. */
export function PhotoRemovalProgress() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const magic = window.setTimeout(() => setStep(1), 2500);
    const waiting = window.setTimeout(() => setStep(2), 12000);
    return () => { window.clearTimeout(magic); window.clearTimeout(waiting); };
  }, []);
  const title = ["Removing background…", "A little magic is happening…", "Still working on your photo…"][step];
  return <div className={styles.overlay} role="status" aria-live="polite" aria-atomic="true">
    <div className={styles.sweep} aria-hidden="true" />
    <div className={styles.content}>
      <span className={styles.orbit} aria-hidden="true"><span>✦</span></span>
      <p className={styles.title}>{title}</p>
      <p className={styles.subtitle}>{step === 2 ? "Some photos take a little longer. Please keep this page open." : "Making space for a fresh background."}</p>
      <span className={styles.dots} aria-hidden="true"><i /><i /><i /></span>
    </div>
  </div>;
}
