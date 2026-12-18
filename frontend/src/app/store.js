import { configureStore } from "@reduxjs/toolkit";
import authReducer, { sessionChanged } from "../features/auth/store/authSlice";
import { onSessionChange } from "../api/client";

export const store = configureStore({
  reducer: {
    auth: authReducer,
  },
  devTools: import.meta.env.DEV,
});

// The API client owns the token; Redux mirrors who is signed in for the UI.
onSessionChange((user) => store.dispatch(sessionChanged(user)));
