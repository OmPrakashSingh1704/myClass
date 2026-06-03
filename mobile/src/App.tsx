import { HashRouter, Routes, Route } from 'react-router-dom'
import { AppShell } from '@/components/app-shell'
import { Home } from '@/pages/Home'
import { Settings } from '@/pages/Settings'
import { Placeholder } from '@/pages/Placeholder'

export default function App() {
  return (
    <HashRouter>
      <AppShell>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/batches" element={<Placeholder title="Batches & students" phase="B" />} />
          <Route path="/fees" element={<Placeholder title="Fees" phase="D" />} />
          <Route path="/templates" element={<Placeholder title="Marksheet templates" phase="E" />} />
          <Route path="/settings" element={<Settings />} />
        </Routes>
      </AppShell>
    </HashRouter>
  )
}
