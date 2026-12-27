import { Navigate, useSearchParams } from "react-router";

const PAGES = { resetPassword: "/reset-password", verifyEmail: "/verify-email" };

/** /auth/action?mode=&oobCode=: the one address Firebase allows for email links. Opens the right page. */
export default function EmailActionPage() {
  const [searchParams] = useSearchParams();
  const page = PAGES[searchParams.get("mode")];
  const code = searchParams.get("oobCode") ?? "";
  return <Navigate to={page ? `${page}?oobCode=${encodeURIComponent(code)}` : "/login"} replace />;
}
