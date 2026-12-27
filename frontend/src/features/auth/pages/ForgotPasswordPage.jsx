import { useEffect, useState } from "react";
import { useLocation } from "react-router";

import { requestPasswordReset } from "../api/authService";
import { Field, FormError, SubmitButton } from "../components/fields";
import Ticket from "../components/Ticket";
import { authErrorMessage, emailProblem } from "../validation";

const RESEND_SECONDS = 30;

/** /forgot-password: ask for a reset link by email. */
export default function ForgotPasswordPage() {
  const location = useLocation();
  const [email, setEmail] = useState(location.state?.email ?? "");
  const [sentTo, setSentTo] = useState(null);
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((seconds) => seconds - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  async function handleSubmit(event) {
    event.preventDefault();
    const address = email.trim();
    const problem = emailProblem(address);
    if (problem) return setError(problem);
    setError("");
    setIsSending(true);
    try {
      await requestPasswordReset(address);
      setSentTo(address);
      setWait(RESEND_SECONDS);
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setIsSending(false);
    }
  }

  const strip = { label: "Back to sign in", to: "/login", state: { ...location.state, email: email.trim() }, back: true };

  const busy = isSending ? "Sending your link" : "";

  if (sentTo) {
    return (
      // The same answer whether or not the address has an account, so nobody can probe for accounts.
      <Ticket key="sent" title="Check your inbox" description={`If ${sentTo} has an account, a link to set a new password is on its way.`} strip={strip} busy={busy}>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 pb-2" noValidate>
          <FormError>{error}</FormError>
          <p className="text-sm leading-relaxed text-muted-foreground">Nothing after a few minutes? Look in your spam folder, or send it again.</p>
          <SubmitButton disabled={isSending || wait > 0}>
            {wait > 0 ? `Send again in ${wait}s` : "Send again"}
          </SubmitButton>
          <button type="button" onClick={() => { setSentTo(null); setError(""); }} className="min-h-10 text-sm font-semibold text-primary hover:underline">
            Use a different email
          </button>
        </form>
      </Ticket>
    );
  }

  return (
    <Ticket key="form" title="Forgot password?" description="We'll email you a link to set a new one." strip={strip} busy={busy}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 pb-4" noValidate>
        <FormError>{error}</FormError>
        <Field id="email" label="Email" type="email" inputMode="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} />
        <SubmitButton disabled={isSending}>Send link</SubmitButton>
      </form>
    </Ticket>
  );
}
