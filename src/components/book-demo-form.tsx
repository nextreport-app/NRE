"use client";

import { useState } from "react";
import { FormNotice } from "@/components/form-notice";
import { BOOK_DEMO_TEAM_SIZES } from "@/lib/validators/book-demo";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";

type Status = "idle" | "loading" | "done" | "error";

const inputClassName =
  "w-full rounded-md border border-navy-border bg-navy px-3 py-2 text-sm text-white outline-none focus:border-accent";

const ERROR_MESSAGE = "Something went wrong. Please email us directly at hello@nextreport.net";

export function BookDemoForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [company, setCompany] = useState("");
  const [teamSize, setTeamSize] = useState<string>(BOOK_DEMO_TEAM_SIZES[0]);
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [sentEmail, setSentEmail] = useState("");
  const [errorMessage, setErrorMessage] = useState(ERROR_MESSAGE);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (status === "loading") return;
    setStatus("loading");

    try {
      const res = await fetchWithTimeout("/api/book-demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, whatsapp, company, teamSize, message }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setErrorMessage(typeof data?.error === "string" ? data.error : ERROR_MESSAGE);
        setStatus("error");
        return;
      }

      setSentEmail(email);
      setName("");
      setEmail("");
      setWhatsapp("");
      setCompany("");
      setTeamSize(BOOK_DEMO_TEAM_SIZES[0]);
      setMessage("");
      setStatus("done");
    } catch (error) {
      setErrorMessage(requestErrorMessage(error, ERROR_MESSAGE));
      setStatus("error");
    }
  }

  if (status === "done") {
    return (
      <FormNotice>
        Demo request sent! We&apos;ll reach out at {sentEmail} within one business day to schedule your walkthrough.
      </FormNotice>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="demo-name" className="mb-1 block text-sm text-ink-secondary">
          Full Name
        </label>
        <input
          id="demo-name"
          type="text"
          required
          maxLength={150}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name"
          className={inputClassName}
        />
      </div>

      <div>
        <label htmlFor="demo-email" className="mb-1 block text-sm text-ink-secondary">
          Work Email
        </label>
        <input
          id="demo-email"
          type="email"
          required
          maxLength={254}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@agency.com"
          className={inputClassName}
        />
      </div>

      <div>
        <label htmlFor="demo-whatsapp" className="mb-1 block text-sm text-ink-secondary">
          WhatsApp Number <span className="text-ink-muted">(optional)</span>
        </label>
        <input
          id="demo-whatsapp"
          type="tel"
          value={whatsapp}
          onChange={(e) => setWhatsapp(e.target.value)}
          placeholder="+91 …, +1 …, or +44 …"
          autoComplete="tel"
          className={inputClassName}
        />
        <p className="mt-1 text-xs text-ink-muted">
          Optional — include country code if you add one (India +91, US +1, UK +44).
        </p>
      </div>

      <div>
        <label htmlFor="demo-company" className="mb-1 block text-sm text-ink-secondary">
          Agency or Company
        </label>
        <input
          id="demo-company"
          type="text"
          required
          value={company}
          maxLength={200}
          onChange={(e) => setCompany(e.target.value)}
          placeholder="Your agency name"
          className={inputClassName}
        />
      </div>

      <div>
        <label htmlFor="demo-team-size" className="mb-1 block text-sm text-ink-secondary">
          Team Size
        </label>
        <select
          id="demo-team-size"
          required
          value={teamSize}
          onChange={(e) => setTeamSize(e.target.value)}
          className={inputClassName}
        >
          {BOOK_DEMO_TEAM_SIZES.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="demo-message" className="mb-1 block text-sm text-ink-secondary">
          What would you like to see?
        </label>
        <textarea
          id="demo-message"
          required
          rows={4}
          value={message}
          maxLength={5000}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="e.g. Meta weekly reports for 8 clients, branded decks, API sync vs CSV..."
          className={inputClassName}
        />
      </div>

      {status === "error" && (
        <FormNotice tone="error">{errorMessage}</FormNotice>
      )}

      <button
        type="submit"
        disabled={status === "loading"}
        className="w-full rounded-md bg-accent-orange px-4 py-2.5 text-sm font-semibold text-navy hover:bg-accent-orange-hover disabled:opacity-60"
      >
        {status === "loading" ? "Sending…" : "Request a Demo"}
      </button>
    </form>
  );
}
