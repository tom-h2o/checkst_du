import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './App.jsx'
import { listenForInstallPrompt } from './lib/install.js'
import { preventZoom } from './lib/zoom.js'
import './index.css'

registerSW({ immediate: true })
// Android meldet frueh, dass die App installierbar ist - das nicht verpassen.
listenForInstallPrompt()
preventZoom()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
