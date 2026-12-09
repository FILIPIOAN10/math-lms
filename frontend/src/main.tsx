import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { captureInstallPrompt, registerServiceWorker } from '@/lib/pwa'
import { reloadOnStaleChunks } from '@/lib/staleBuild'
import { initTheme } from '@/lib/theme'
import { initTextSize } from '@/lib/textSize'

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
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
