import process from 'node:process'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const FIREBASE_KEYS = ['API_KEY', 'AUTH_DOMAIN', 'PROJECT_ID', 'STORAGE_BUCKET', 'MESSAGING_SENDER_ID', 'APP_ID', 'MEASUREMENT_ID']

/** What the live site may load, so an injected script has nowhere to run from or send to. */
function contentSecurityPolicy(apiUrl = '') {
  const api = /^https?:/.test(apiUrl) ? new URL(apiUrl).origin : ''
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
    // Google sign-in, Firebase's bot check and Analytics
    "script-src 'self' https://apis.google.com https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/ https://www.googletagmanager.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' https: data: blob:" + (api.startsWith('http:') ? ` ${api}` : ''), // profile pictures can be on any site
    `connect-src 'self' ${api} https://*.googleapis.com https://apis.google.com https://www.google.com/recaptcha/ https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com`,
    'frame-src https:', // admins can add streaming servers on any site
  ].join('; ')
}

const cspPlugin = (apiUrl) => ({
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [{
    tag: 'meta',
    attrs: { 'http-equiv': 'Content-Security-Policy', content: contentSecurityPolicy(apiUrl) },
    injectTo: 'head-prepend',
  }],
})

/**
 * Almost every page needs today's trending titles (Home's hero, the login wall, page headers).
 * Asking for them in the HTML saves waiting for the scripts first. Same URL as fetchTrendingHome("movie").
 */
const preloadPlugin = (apiUrl = '/api/v1') => ({
  name: 'preload-trending',
  apply: 'build',
  transformIndexHtml: () => [{
    tag: 'link',
    attrs: {
      rel: 'preload', as: 'fetch', crossorigin: 'anonymous',
      href: `${apiUrl.replace(/\/+$/, '')}/tmdb/trending/movie/day?language=en-US`,
    },
    injectTo: 'head',
  }],
})

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  // Without them the site builds but nobody can sign in, so stop here instead.
  const missing = FIREBASE_KEYS.map((key) => `VITE_FIREBASE_${key}`).filter((name) => !env[name])
  if (command === 'build' && missing.length) {
    throw new Error(`Set these in frontend/.env or on the build host: ${missing.join(', ')}`)
  }

  return {
    plugins: [
      react(),
      tailwindcss(),
      cspPlugin(env.VITE_API_BASE_URL),
      preloadPlugin(env.VITE_API_BASE_URL || undefined),
    ],
    // Apart from public/assets: these names change with their content, so hosts can cache them for good.
    build: { assetsDir: 'static' },
    server: {
      // In development the app calls /api/v1/... on its own origin and Vite forwards it
      // to FastAPI, so there is no CORS and the refresh cookie is first-party.
      proxy: {
        '/api': {
          target: env.BACKEND_URL || 'http://127.0.0.1:8000',
          changeOrigin: true,
        },
      },
    },
  }
})
