/**
 * TMDB requests go through the backend proxy (/api/v1/tmdb/*), which adds the API key,
 * caches responses and returns TMDB's JSON unchanged. The key never reaches the browser.
 */
import axios from "axios";
import { API_BASE_URL } from "./client";

export const TMDB_IMAGE_BASE_URL = `${API_BASE_URL}/images/`;

const tmdbApi = axios.create({
  baseURL: `${API_BASE_URL}/tmdb`,
  timeout: 15_000,
  params: {
    language: "en-US",
  },
});

export default tmdbApi;
