"use client";

import { useEffect } from "react";
import styles from "./TransientToast.module.css";

/** Only for transient, non-critical action feedback. Never replace warnings. */
export default function TransientToast({ message, onDismiss }: {
  message: string;
  onDismiss: () => void;
}) {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, 3600);
    return () => window.clearTimeout(timer);
  }, [message, onDismiss]);

  return <div className={styles.toast} role="status" aria-live="polite">
    <span>{message}</span>
    <button type="button" onClick={onDismiss} aria-label="Затвори уведомлението">×</button>
  </div>;
}
