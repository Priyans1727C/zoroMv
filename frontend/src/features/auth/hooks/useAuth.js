import { useSelector } from "react-redux";
import { selectAuth } from "../store/authSlice";

export default function useAuth() {
  const { user, status } = useSelector(selectAuth);
  return {
    user,
    status,
    isAuthenticated: status === "authenticated",
    isLoading: status === "loading",
  };
}
