/** What to call someone: their name, else their username, else a stand-in (the API uses the same one). */
export const nameOf = (user) => user.display_name || user.username || "New member";

/** "@neo", or an invitation while they haven't chosen a username. */
export const handleOf = (user) => (user.username ? `@${user.username}` : "Choose a username");

const SKIPPED_KEY = "zoromv_profile_skipped"; // id of the account that pressed "Skip for now" here

export const skipProfileSetup = (user) => localStorage.setItem(SKIPPED_KEY, user.id);

/** Whether to ask for a username after signing in: once per device, until they choose one. */
export const needsProfileSetup = (user) => !user.username && localStorage.getItem(SKIPPED_KEY) !== user.id;
