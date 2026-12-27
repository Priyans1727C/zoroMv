import { useState } from "react";
import { Link, useSearchParams } from "react-router";

import { resetPassword } from "../api/authService";
import { Field, FormError, SubmitButton } from "../components/fields";
import Ticket from "../components/Ticket";
import { authErrorMessage, newPasswordProblem } from "../validation";
import { primaryPill } from "../../shared/components/page/styles";

/** /reset-password?oobCode=: where the link in the reset email lands. */
export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const code = searchParams.get("oobCode");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [result, setResult] = useState(null);

  async function handleSubmit(event) {
    event.preventDefault();
    const problem = newPasswordProblem(password) || (password === repeat ? "" : "The passwords don't match.");
    if (problem) return setError(problem);
    setError("");
    setIsSaving(true);
    try {
      setResult(await resetPassword({ code, newPassword: password }));
    } catch (err) {
      setError(authErrorMessage(err));
      setIsSaving(false);
    }
  }

  if (result) {
    return (
      <Ticket key="done" title="Password changed" description={result.signedOutEverywhere ? "Every device was signed out." : "Your new password is ready."} strip={{ label: "Sign in", to: "/login" }}>
        <p className="pb-4 pt-1 text-sm leading-relaxed text-muted-foreground">Sign in with your new password to keep watching.</p>
      </Ticket>
    );
  }

  const back = { label: "Back to sign in", to: "/login", back: true };

  if (!code) {
    return (
      <Ticket key="broken" title="Broken link" description="This link is missing its code." strip={back}>
        <p className="pb-4 pt-1 text-sm leading-relaxed text-muted-foreground">Open the link from the email again, or ask for a new one.</p>
        <Link to="/forgot-password" className={`${primaryPill} mb-4 w-full`}>Get a new link</Link>
      </Ticket>
    );
  }

  return (
    <Ticket key="form" title="New password" description="Choose one you don't use anywhere else." strip={back} busy={isSaving ? "Saving your password" : ""}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 pb-2" noValidate>
        <FormError>{error}</FormError>
        <Field id="new-password" label="New password" hint="At least 8 characters." isPassword autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
        <Field id="repeat-password" label="Repeat new password" isPassword autoComplete="new-password" value={repeat} onChange={(event) => setRepeat(event.target.value)} />
        <SubmitButton disabled={isSaving}>Save password</SubmitButton>
        <Link to="/forgot-password" className="py-2 text-center text-sm font-semibold text-primary hover:underline">Get a new link</Link>
      </form>
    </Ticket>
  );
}
