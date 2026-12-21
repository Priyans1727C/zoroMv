import { createSlice } from "@reduxjs/toolkit";

/**
 * status:
 * - "loading": checking for an existing session on page load
 * - "authenticated": signed in (`user` is set)
 * - "guest": not signed in. Guests can browse and watch everything.
 */
const initialState = { user: null, status: "loading" };

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    sessionChanged(state, action) {
      state.user = action.payload ?? null;
      state.status = action.payload ? "authenticated" : "guest";
    },
  },
});

export const { sessionChanged } = authSlice.actions;
export const selectAuth = (state) => state.auth;
export default authSlice.reducer;
