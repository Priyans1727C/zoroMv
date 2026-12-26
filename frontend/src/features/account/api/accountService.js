import api from "../../../api/client";

export async function fetchProfile() {
  const { data } = await api.get("/users/me");
  return data;
}

/** {username?, display_name?, avatar_url?}; send null to clear the last two. 409 if the username is taken. */
export async function updateProfile(changes) {
  const { data } = await api.patch("/users/me", changes);
  return data;
}

export async function fetchPreferences() {
  const { data } = await api.get("/users/me/preferences");
  return data;
}

/** Only the fields sent change: {language, autoplay_next_episode, preferred_audio, default_server}. */
export async function updatePreferences(changes) {
  const { data } = await api.patch("/users/me/preferences", changes);
  return data;
}
