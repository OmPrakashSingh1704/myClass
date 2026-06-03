import { createRoot } from 'react-dom/client'
import { defineCustomElements } from 'jeep-sqlite/loader'
import './index.css'
import App from './App.tsx'
import { DbProvider } from '@/db/provider'

// Register the jeep-sqlite web component used by @capacitor-community/sqlite on the web platform.
defineCustomElements(window)

createRoot(document.getElementById('root')!).render(
  <DbProvider>
    <App />
  </DbProvider>,
)
