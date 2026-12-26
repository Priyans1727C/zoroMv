import { nameOf } from "../../features/account/profile";

const initials = (name = "") =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("") || "?";

/** The user's picture, or their initials on a gradient. */
export default function Avatar({ user, className = "h-10 w-10 text-sm" }) {
  if (user.avatar_url) {
    return <img src={user.avatar_url} alt="" className={`${className} rounded-full object-cover`} />;
  }
  return (
    <div className={`${className} grid place-items-center rounded-full bg-gradient-to-br from-primary/60 to-primary/20 font-bold text-primary-foreground`}>
      {initials(nameOf(user))}
    </div>
  );
}
