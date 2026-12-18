import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { motion } from "framer-motion";
import { Loader2, Sparkles } from "lucide-react";

import useAuth from "../hooks/useAuth";
import { login, register } from "../api/authService";
import { apiErrorMessage } from "../../../api/client";

const inputCls =
  "h-11 w-full rounded-xl bg-surface-2/50 px-4 text-sm outline-none ring-1 ring-white/10 placeholder:text-muted-foreground focus:ring-primary/50";

/**
 * Sign in / create account. Accounts are optional: they only keep favourites,
 * comments and continue watching in sync. Watching never needs one.
 */
export default function AuthPage({ mode = "login" }) {
  const isRegister = mode === "register";
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated } = useAuth();
  const redirectTo = location.state?.from ?? "/";

  const [form, setForm] = useState({ email: "", username: "", displayName: "", password: "" });
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (isAuthenticated && !isSubmitting) return <Navigate to={redirectTo} replace />;

  const update = (field) => (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }));

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);
    try {
      if (isRegister) await register(form);
      else await login(form);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(apiErrorMessage(err));
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4 py-10">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="glass-panel w-full max-w-md rounded-3xl p-8"
      >
        <div className="mb-6 flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-primary/15">
            <Sparkles className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">{isRegister ? "Create your account" : "Welcome back"}</h1>
            <p className="text-xs text-muted-foreground">
              Optional: keep favourites, comments and continue watching across devices.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3" noValidate>
          <input className={inputCls} type="email" autoComplete="email" placeholder="Email" value={form.email} onChange={update("email")} required />
          {isRegister && (
            <>
              <input className={inputCls} autoComplete="username" placeholder="Username (3-30 letters, numbers, _)" value={form.username} onChange={update("username")} required />
              <input className={inputCls} autoComplete="nickname" placeholder="Display name (optional)" value={form.displayName} onChange={update("displayName")} />
            </>
          )}
          <input
            className={inputCls}
            type="password"
            autoComplete={isRegister ? "new-password" : "current-password"}
            placeholder={isRegister ? "Password (at least 8 characters)" : "Password"}
            value={form.password}
            onChange={update("password")}
            required
          />

          {error && (
            <p role="alert" className="whitespace-pre-line rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-2 flex h-11 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold text-primary-foreground transition-opacity disabled:opacity-60"
          >
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {isRegister ? "Create account" : "Sign in"}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          {isRegister ? "Already have an account?" : "New to ZoroMv?"}{" "}
          <Link to={isRegister ? "/login" : "/register"} state={location.state} className="font-semibold text-primary">
            {isRegister ? "Sign in" : "Create one"}
          </Link>
          {" · "}
          <Link to="/" className="font-semibold text-foreground/80 hover:text-foreground">Keep browsing as guest</Link>
        </p>
      </motion.div>
    </div>
  );
}
