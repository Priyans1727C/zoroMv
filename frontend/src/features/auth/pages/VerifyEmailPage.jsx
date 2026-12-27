import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, Navigate, useLocation, useSearchParams } from "react-router";
import { Loader2 } from "lucide-react";

import { needsProfileSetup } from "../../account/profile";
import useTicketExit from "../hooks/useTicketExit";
import { checkConfirmation, confirmEmail, resendConfirmation } from "../api/authService";
import { FormError, SubmitButton } from "../components/fields";
import Ticket from "../components/Ticket";
import { authErrorMessage } from "../validation";

const RESEND_SECONDS = 30;
const textCls = "pb-4 pt-1 text-sm leading-relaxed text-muted-foreground";

/** "Send it again", once the last email has had time to arrive. */
function ResendButton({ startWaiting }) {
  const [wait, setWait] = useState(startWaiting ? RESEND_SECONDS : 0);
  const resend = useMutation({ mutationFn: resendConfirmation, onSuccess: () => setWait(RESEND_SECONDS) });

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((seconds) => seconds - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  return (
    <>
      <FormError>{resend.isError ? authErrorMessage(resend.error) : ""}</FormError>
      <button
        type="button"
        onClick={() => resend.mutate()}
        disabled={wait > 0 || resend.isPending}
        className="min-h-10 text-sm font-semibold text-primary hover:underline disabled:text-muted-foreground disabled:no-underline"
      >
        {wait > 0 ? `Send again in ${wait}s` : "Send the email again"}
      </button>
    </>
  );
}

/**
 * /verify-email: waiting for the visitor to confirm their address. Also where the emailed
 * link lands (?oobCode=). Coming back to this tab after opening the link signs them in.
 */
export default function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const code = searchParams.get("oobCode");
  const location = useLocation();
  const { torn, enter } = useTicketExit();
  const [asked, setAsked] = useState(false);

  // Queries, not effects: the code works once, and this never sends it twice.
  const link = useQuery({
    queryKey: ["confirm-email", code],
    queryFn: () => confirmEmail(code),
    enabled: Boolean(code),
    retry: false,
    staleTime: Infinity,
  });
  const check = useQuery({
    queryKey: ["email-confirmation", code],
    queryFn: checkConfirmation,
    enabled: !code || !link.isPending,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: (query) => query.state.data?.status === "waiting" && "always",
  });

  const status = check.data?.status;
  const guest = { label: "Continue as guest", onClick: () => enter("guest"), disabled: Boolean(torn) };
  const signIn = { label: "Sign in", to: "/login", state: { from: location.state?.from } };

  if (status === "confirmed" && !torn && needsProfileSetup(check.data.user)) {
    return <Navigate to="/welcome" replace state={location.state} />;
  }

  if (status === "confirmed") {
    return (
      <Ticket key="done" title="Email confirmed" description="You're signed in." strip={{ label: "Start watching", onClick: () => enter("account"), disabled: Boolean(torn) }} torn={torn}>
        <p className={textCls}>Your list, comments and progress now follow you to every device.</p>
      </Ticket>
    );
  }

  if (check.isPending) {
    return (
      <Ticket key="busy" title="One moment" description="Checking your email address." strip={guest} torn={torn}>
        <p className="grid place-items-center pb-5 pt-2" role="status" aria-label="Checking your email address">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </p>
      </Ticket>
    );
  }

  // Opened on another device than the one they signed up on.
  if (link.isSuccess) {
    return (
      <Ticket key="elsewhere" title="Email confirmed" description="Your account is ready." strip={signIn} torn={torn}>
        <p className={textCls}>Sign in with your email and password to start using it.</p>
      </Ticket>
    );
  }

  if (status === "waiting") {
    const notSent = location.state?.emailSent === false;
    return (
      <Ticket
        key="waiting"
        title="Check your inbox"
        description={notSent ? `We couldn't send the email to ${check.data.email}.` : `Open the link we sent to ${check.data.email} to finish.`}
        strip={guest}
        torn={torn}
      >
        <div className="flex flex-col gap-3 pb-2">
          <FormError>{link.isError ? authErrorMessage(link.error) : check.isError ? authErrorMessage(check.error) : ""}</FormError>
          <p className="text-sm leading-relaxed text-muted-foreground" role="status">
            {asked && !check.isFetching
              ? "Not confirmed yet. Open the link in the email, then try again."
              : "It can take a few minutes. Look in your spam folder too."}
          </p>
          <SubmitButton type="button" onClick={() => { setAsked(true); check.refetch(); }} busy={check.isFetching}>I've confirmed it</SubmitButton>
          <ResendButton startWaiting={location.state?.emailSent === true} />
          <Link to="/register" state={{ from: location.state?.from }} className="py-2 text-center text-sm font-semibold text-primary hover:underline">Use a different email</Link>
        </div>
      </Ticket>
    );
  }

  const error = link.error ?? check.error;
  return (
    <Ticket key="failed" title="Not confirmed" description={code ? "This link didn't work." : "Sign in to confirm your email."} strip={signIn} torn={torn}>
      <div className="flex flex-col gap-3 pb-4">
        <FormError>{error ? authErrorMessage(error) : ""}</FormError>
        <p className="text-sm leading-relaxed text-muted-foreground">Sign in and we'll send you a new link.</p>
      </div>
    </Ticket>
  );
}
