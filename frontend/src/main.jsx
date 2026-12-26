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

// Restore a signed-in session from the refresh cookie (guests skip this).
restoreSession()

// Live site only, so development visits don't count. Ad blockers may stop it; that's fine.
if (import.meta.env.PROD) {
  import('./lib/analytics').then(({ startAnalytics }) => startAnalytics()).catch(() => {})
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