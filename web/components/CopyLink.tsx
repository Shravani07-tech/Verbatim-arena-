"use client";

import { useState } from "react";

/** Copies the report's address. Anyone with the link can open the report: there are no accounts. */
export function CopyLink({ path, className = "" }: { path: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    const url = new URL(path, window.location.origin).toString();
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.prompt("Copy this link", url);
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <button onClick={copy} className={className} aria-live="polite">
      {copied ? "Link copied" : "Copy share link"}
    </button>
  );
}
