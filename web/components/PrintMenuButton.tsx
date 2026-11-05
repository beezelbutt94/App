"use client";

export default function PrintMenuButton() {
  return <button type="button" className="btn secondary no-print" onClick={() => window.print()}>
    Печат на менюто и покупките
  </button>;
}
