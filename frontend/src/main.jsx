import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from "react-router";
import { Provider } from 'react-redux';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'

import App from './routes/App.jsx'
import './index.css'
import ErrorBoundary from './layouts/components/ErrorBoundary'
import { store } from './app/store.js';
import { restoreSession } from './features/auth/api/authService';
import { fetchTrendingHome } from './features/home/api/tmdbService';
import { onFirstInteraction } from './lib/defer';
import { preloadFirstPage, preloadOtherPages } from './routes/pages';


const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Don't hammer the API on 4xx (bad id, signed out); retry network/5xx once.
      retry: (failureCount, error) => {
        const status = error?.response?.status
        return status && status < 500 ? false : failureCount < 1
      },
      refetchOnWindowFocus: false,
    },
  },
})

// A tab left open while a new version went live asks for files that are gone: get the new version.
window.addEventListener('vite:preloadError', () => {
  const lastReload = Number(sessionStorage.getItem('zoromv_reloaded_at'))
  if (Date.now() - lastReload < 60_000) return // it didn't help; the crash screen takes over
  sessionStorage.setItem('zoromv_reloaded_at', Date.now())
  window.location.reload()
})

preloadFirstPage()
// Nearly every page shows today's titles (useTrendingHome); index.html already asked for them.
queryClient.prefetchQuery({ queryKey: ['trending', 'movie'], queryFn: () => fetchTrendingHome('movie'), staleTime: 3_600_000 })

// Restore a signed-in session from the refresh cookie (guests skip this).
restoreSession()

// Live site only, so development visits don't count. Ad blockers may stop it; that's fine.
// Neither this nor the other pages may slow down the one being opened.
if (import.meta.env.PROD) {
  onFirstInteraction(preloadOtherPages, 8000)
  onFirstInteraction(() => import('./lib/analytics').then(({ startAnalytics }) => startAnalytics()).catch(() => {}), 8000)
}

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <StrictMode>
      <QueryClientProvider client={queryClient}>
      <Provider store={store}>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </Provider>
      {import.meta.env.DEV && <ReactQueryDevtools initialIsOpen={false} />}
     </QueryClientProvider>
    </StrictMode>
  </BrowserRouter>
)