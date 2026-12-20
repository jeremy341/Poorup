import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AppShell } from './shell/AppShell';
import { OverviewPage } from './pages/OverviewPage';
import { RoomsPage } from './pages/RoomsPage';
import { MatchHealthPage } from './pages/MatchHealthPage';
import { EconomyPage } from './pages/EconomyPage';
import { ReleasePage } from './pages/ReleasePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { AuditPage } from './pages/AuditPage';
import { BotsPage } from './pages/BotsPage';
import { ProvidersPage } from './pages/ProvidersPage';
import { DiagnosticsPage } from './pages/DiagnosticsPage';
import { McpPage } from './pages/McpPage';

export function App() {
  return (
    <BrowserRouter basename="/admin">
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<OverviewPage />} />
          <Route path="overview" element={<OverviewPage />} />
          <Route path="rooms" element={<RoomsPage />} />
          <Route path="diagnostics" element={<DiagnosticsPage />} />
          <Route path="mcp" element={<McpPage />} />
          <Route path="bots" element={<BotsPage />} />
          <Route path="providers" element={<ProvidersPage />} />
          <Route path="analytics" element={<Navigate to="match-health" replace />} />
          <Route path="analytics/match-health" element={<MatchHealthPage />} />
          <Route path="analytics/economy" element={<EconomyPage />} />
          <Route path="release" element={<ReleasePage />} />
          <Route path="audit" element={<AuditPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
