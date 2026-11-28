import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/pixelify-sans/latin-700.css'
import './index.css'
import App from './App.tsx'
import { isDevSandbox } from './lib/studyClock'

const DevSandbox = import.meta.env.DEV && isDevSandbox()
  ? lazy(() => import('./dev/DevSandbox'))
  : null

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {DevSandbox ? (
      <Suspense fallback={<p className="p-5 text-sm">Opening development sandbox …</p>}>
        <DevSandbox />
      </Suspense>
    ) : <App />}
  </StrictMode>,
)
