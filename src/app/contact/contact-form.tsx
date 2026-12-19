"use client";
import { useState } from "react";

/**
 * Contact form. There is no email-sending backend in this app, so submitting
 * opens the visitor's own email client with a pre-filled message addressed to
 * the product's configured contact email. No message is stored by this app.
 * When no contact email is configured, the form is disabled and the page
 * explains how to set one — no fake address is shown.
 */
export default function ContactForm({ contactEmail }: { contactEmail?: string }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!contactEmail) {
      setError("No contact email is configured yet. Set one in the SaaS profile settings on the dashboard.");
      return;
    }
    if (!name.trim() || !email.trim() || !message.trim()) {
      setError("Please fill in your name, email and message.");
      return;
    }
    const subject = encodeURIComponent(`Contact: ${name.trim()}`);
    const body = encodeURIComponent(`Name: ${name.trim()}\nEmail: ${email.trim()}\n\n${message.trim()}`);
    window.location.href = `mailto:${contactEmail}?subject=${subject}&body=${body}`;
    setSent(true);
  }

  return (
    <form onSubmit={submit}>
      <label>Your name</label>
      <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" disabled={!contactEmail} />
      <label>Your email</label>
      <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" disabled={!contactEmail} />
      <label>Message</label>
      <textarea value={message} onChange={(e) => setMessage(e.target.value)} disabled={!contactEmail} />
      {error && <p className="error">{error}</p>}
      {sent && <p className="success">Your email client should now open with the message ready to send.</p>}
      <div className="row">
        <button type="submit" disabled={!contactEmail}>Send message</button>
      </div>
      <p className="muted">
        Sending opens your own email app. This site does not store your message.
      </p>
    </form>
  );
}
