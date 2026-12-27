import { useState } from "react";
import { useDispatch } from "react-redux";
import { Navigate } from "react-router";

import { updateProfile } from "../../account/api/accountService";
import { skipProfileSetup } from "../../account/profile";
import { Field, FormError, SubmitButton } from "../components/fields";
import Ticket from "../components/Ticket";
import useAuth from "../hooks/useAuth";
import useTicketExit from "../hooks/useTicketExit";
import { sessionChanged } from "../store/authSlice";
import { authErrorMessage, usernameProblem } from "../validation";

function SetupForm({ user, exit }) {
  const dispatch = useDispatch();
  const { torn, enter } = exit;
  const [form, setForm] = useState({ username: "", displayName: user.display_name ?? "" });
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isSetUp] = useState(Boolean(user.username)); // on arrival: saving leaves through enter()

  const update = (name) => (event) => setForm((prev) => ({ ...prev, [name]: event.target.value }));

  async function handleSubmit(event) {
    event.preventDefault();
    const problem = usernameProblem(form.username);
    if (problem) return setError(problem);
    setError("");
    setIsSaving(true);
    try {
      const updated = await updateProfile({
        username: form.username.trim(),
        display_name: form.displayName.trim() || null,
      });
      enter("account");
      dispatch(sessionChanged(updated));
    } catch (err) {
      setError(authErrorMessage(err));
      setIsSaving(false);
    }
  }

  const skip = () => {
    skipProfileSetup(user);
    enter("guest");
  };

  if (isSetUp) return <Navigate to={exit.returnTo} replace />;

  return (
    <Ticket
      title="Your profile"
      description="Choose the name people see next to your comments."
      strip={{ label: "Skip for now", onClick: skip, disabled: isSaving || Boolean(torn) }}
      torn={torn}
      busy={isSaving ? "Saving your profile" : ""}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 pb-4" noValidate>
        <FormError>{error}</FormError>
        <Field id="username" label="Username" hint="3 to 30 letters, numbers or underscores." autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={30} value={form.username} onChange={update("username")} />
        <Field id="display-name" label="Display name (optional)" autoComplete="name" maxLength={40} required={false} value={form.displayName} onChange={update("displayName")} />
        <SubmitButton disabled={isSaving}>Save profile</SubmitButton>
      </form>
    </Ticket>
  );
}

/** /welcome: a new account chooses its username. Skippable; the Profile page has the same fields. */
export default function WelcomePage() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const exit = useTicketExit();

  if (isLoading) return null;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <SetupForm user={user} exit={exit} />;
}
