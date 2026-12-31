import { StrictMode } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { queryClient } from '@/lib/queryClient'
import { reportUncaughtErrors } from '@/lib/clientErrors'
import { captureInstallPrompt, registerServiceWorker } from '@/lib/pwa'
import { reloadOnStaleChunks } from '@/lib/staleBuild'
import { initTheme } from '@/lib/theme'
import { initTextSize } from '@/lib/textSize'
import { flushWhenHidden } from '@/lib/usage'

// First of all, so an error of the start-up itself is told too.
reportUncaughtErrors()
flushWhenHidden()
// E11: before React draws anything - the install prompt can fire that early.
captureInstallPrompt()
registerServiceWorker()
// A tab opened before a deploy asks for files the server no longer has: load the new version (once).
reloadOnStaleChunks()
initTheme()
initTextSize()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>,
)
