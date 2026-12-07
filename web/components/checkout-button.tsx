"use client";

import { useState } from "react";

export function CheckoutButton() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function startCheckout() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/billing/checkout", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not start checkout.");
      if (result.url) window.location.assign(result.url);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not start checkout.");
      setBusy(false);
    }
  }

  return <div><button className="button button-dark" onClick={startCheckout} disabled={busy}>{busy ? "Opening checkout…" : "Buy 10 edit credits"} <span>↗</span></button>{message && <p className="form-error">{message}</p>}</div>;
}
