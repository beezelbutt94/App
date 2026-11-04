"use client";

import { useFormStatus } from "react-dom";

/** Disable only after submission; server authorization and spending caps remain mandatory. */
export default function BoardSubmit({children, name, value}: {children: string; name?: string; value?: string}) {
  const {pending} = useFormStatus();
  return <button type="submit" name={name} value={value} disabled={pending} aria-disabled={pending}>
    {pending ? "Working…" : children}
  </button>;
}
