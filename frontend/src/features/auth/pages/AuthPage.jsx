import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";

import { needsProfileSetup } from "../../account/profile";
import useAuth from "../hooks/useAuth";
import useTicketExit from "../hooks/useTicketExit";
import { login, register } from "../api/authService";
import { authErrorMessage, emailProblem, newPasswordProblem } from "../validation";
import { Field, FormError, SubmitButton } from "../components/fields";
import GoogleButton from "../components/GoogleButton";
import Ticket from "../components/Ticket";

const COPY = {
  login: {
    title: "Sign in",
    description: "Pick up your list and episodes where you left them.",
    submit: "Sign in",
    switchText: "New to ZoroMv?",
    switchLink: "Create an account",
    switchTo: "/register",
  },
  register: {
    title: "Join ZoroMv",
    description: "Keep your list, comments and progress on every device.",
    submit: "Create account",
    switchText: "Already have an account?",
    switchLink: "Sign in",
    switchTo: "/login",
  },
};

/** The first problem with the form, or "" when it can be sent. */
function findProblem({ email, password }, isRegister) {
  if (isRegister) return emailProblem(email) || newPasswordProblem(password);
  return emailProblem(email) || (password ? "" : "Enter your password.");
}

/**
 * /login and /register: Google on the stub, the email form on the body, and a strip
 * that lets guests in. Everyone not signed in starts here (see EntryGate).
 */
export default function AuthPage({ mode = "login" }) {
  const isRegister = mode === "register";
  const copy = COPY[mode];
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { torn, enter, returnTo } = useTicketExit();

  const [form, setForm] = useState({ email: location.state?.email ?? "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(""); // what is happening, or ""
  const isSubmitting = Boolean(busy);

  // While submitting, enter() leaves the page once the ticket has torn.
  if (isAuthenticated && !isSubmitting) return <Navigate to={returnTo} replace />;

  const update = (name) => (event) => setForm((prev) => ({ ...prev, [name]: event.target.value }));
  const fail = (message) => {
    setError(message);
    setBusy("");
  };
  const start = (message) => {
    setError("");
    setBusy(message);
  };
  const finish = (user) => {
    if (!needsProfileSetup(user)) return enter("account");
    navigate("/welcome", { replace: true, state: location.state });
  };

  async function handleSubmit(event) {
    event.preventDefault();
    const problem = findProblem(form, isRegister);
    if (problem) return fail(problem);
    start(isRegister ? "Creating your account" : "Signing you in");
    try {
      const credentials = { email: form.email.trim(), password: form.password };
      const result = await (isRegister ? register(credentials) : login(credentials));
      if (isRegister || result.needsConfirmation) {
        return navigate("/verify-email", { state: { ...location.state, emailSent: result.emailSent } });
      }
      finish(result.user);
    } catch (err) {
      fail(authErrorMessage(err));
    }
  }

  return (
    <Ticket
      title={copy.title}
      description={copy.description}
      stub={
        <GoogleButton
          busy={isSubmitting}
          onOpen={() => start("Waiting for Google")}
          onStart={() => start("Signing you in")}
          onSuccess={finish}
          onError={fail}
        />
      }
      strip={{ label: "Continue as guest", onClick: () => enter("guest"), disabled: isSubmitting || Boolean(torn) }}
      torn={torn}
      busy={busy}
    >
      <p className="mb-4 text-center text-sm text-muted-foreground">or use your email</p>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <FormError>{error}</FormError>
        <Field id="email" label="Email" type="email" inputMode="email" autoComplete={isRegister ? "email" : "username"} value={form.email} onChange={update("email")} />
        <Field
          id="password"
          label="Password"
          isPassword
          hint={isRegister ? "At least 8 characters." : undefined}
          autoComplete={isRegister ? "new-password" : "current-password"}
          value={form.password}
          onChange={update("password")}
          aside={
            !isRegister && (
              <Link to="/forgot-password" state={{ ...location.state, email: form.email.trim() }} className="-my-2 py-2 font-medium text-primary hover:underline">
                Forgot password?
              </Link>
            )
          }
        />
        <SubmitButton disabled={isSubmitting}>{copy.submit}</SubmitButton>
      </form>

      <p className="mt-2 text-center text-sm text-muted-foreground">
        {copy.switchText}{" "}
        <Link to={copy.switchTo} state={location.state} replace onClick={() => setError("")} className="inline-block py-2 font-semibold text-primary hover:underline">
          {copy.switchLink}
        </Link>
      </p>
    </Ticket>
  );
}
