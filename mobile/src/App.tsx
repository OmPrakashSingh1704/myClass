import { HashRouter, Routes, Route } from 'react-router-dom'
import { AppShell } from '@/components/app-shell'
import { BackButtonHandler } from '@/components/back-button-handler'
import { Home } from '@/pages/Home'
import { Settings } from '@/pages/Settings'
import { Batches } from '@/pages/Batches'
import { BatchDetail } from '@/pages/BatchDetail'
import { Attendance } from '@/pages/Attendance'
import { Consolidated } from '@/pages/Consolidated'
import { Fees } from '@/pages/Fees'
import { BatchFees } from '@/pages/BatchFees'
import { Receipt } from '@/pages/Receipt'
import { Templates } from '@/pages/Templates'
import { Exams } from '@/pages/Exams'
import { ExamDetail } from '@/pages/ExamDetail'

export default function App() {
  return (
    <HashRouter>
      <BackButtonHandler />
      <AppShell>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/batches" element={<Batches />} />
          <Route path="/batches/:id" element={<BatchDetail />} />
          <Route path="/batches/:id/attendance" element={<Attendance />} />
          <Route path="/batches/:id/consolidated" element={<Consolidated />} />
          <Route path="/batches/:id/fees" element={<BatchFees />} />
          <Route path="/batches/:id/exams" element={<Exams />} />
          <Route path="/batches/:id/exams/:examId" element={<ExamDetail />} />
          <Route path="/receipt/:paymentId" element={<Receipt />} />
          <Route path="/fees" element={<Fees />} />
          <Route path="/templates" element={<Templates />} />
          <Route path="/settings" element={<Settings />} />
        </Routes>
      </AppShell>
    </HashRouter>
  )
}
