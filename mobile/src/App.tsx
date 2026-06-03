import { HashRouter, Routes, Route } from 'react-router-dom'
import { AppShell } from '@/components/app-shell'
import { Home } from '@/pages/Home'
import { Settings } from '@/pages/Settings'
import { Batches } from '@/pages/Batches'
import { BatchDetail } from '@/pages/BatchDetail'
import { Placeholder } from '@/pages/Placeholder'

export default function App() {
  return (
    <HashRouter>
      <AppShell>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/batches" element={<Batches />} />
          <Route path="/batches/:id" element={<BatchDetail />} />
          <Route path="/fees" element={<Placeholder title="Fees" phase="D" />} />
          <Route path="/templates" element={<Placeholder title="Marksheet templates" phase="E" />} />
          <Route path="/settings" element={<Settings />} />
        </Routes>
      </AppShell>
    </HashRouter>
  )
}
