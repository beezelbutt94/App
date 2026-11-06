"use client";

import styles from "./TransientNotice.module.css";

/** Short confirmation after a user action. Never use for safety or billing warnings. */
export default function TransientNotice({
  message, onDismiss,
}: { message: string | null; onDismiss: () => void }) {
  if (!message) return null;
  return (
    <div className={styles.notice} role="status" aria-live="polite" aria-atomic="true">
      <span>{message}</span>
      <button type="button" className={styles.dismiss} onClick={onDismiss}
        aria-label="Затвори известието">×</button>
    </div>
  );
}
