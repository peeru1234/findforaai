import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastContainer } from './components/ToastContainer';
import { AppDataProvider } from './context/AppDataContext';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { LandingPage } from './pages/LandingPage';

const LoginPage = lazy(() =>
  import('./pages/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const RegisterPage = lazy(() =>
  import('./pages/RegisterPage').then((m) => ({ default: m.RegisterPage }))
);
const ForgotPasswordPage = lazy(() =>
  import('./pages/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage }))
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const ReportLostPage = lazy(() =>
  import('./pages/ReportLostPage').then((m) => ({ default: m.ReportLostPage }))
);
const ReportFoundPage = lazy(() =>
  import('./pages/ReportFoundPage').then((m) => ({ default: m.ReportFoundPage }))
);
const InvestigationRoomPage = lazy(() =>
  import('./pages/InvestigationRoomPage').then((m) => ({ default: m.InvestigationRoomPage }))
);
const CampusMapPage = lazy(() =>
  import('./pages/CampusMapPage').then((m) => ({ default: m.CampusMapPage }))
);
const ItemDetailsPage = lazy(() =>
  import('./pages/ItemDetailsPage').then((m) => ({ default: m.ItemDetailsPage }))
);
const MatchDetailsPage = lazy(() =>
  import('./pages/MatchDetailsPage').then((m) => ({ default: m.MatchDetailsPage }))
);
const OwnershipVerificationPage = lazy(() =>
  import('./pages/OwnershipVerificationPage').then((m) => ({
    default: m.OwnershipVerificationPage,
  }))
);
const RecoveryCenterPage = lazy(() =>
  import('./pages/RecoveryCenterPage').then((m) => ({ default: m.RecoveryCenterPage }))
);
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const AdminDashboardPage = lazy(() =>
  import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

const RouteLoadingFallback: React.FC = () => (
  <div className="flex min-h-screen items-center justify-center bg-[#080D1B] text-slate-300">
    <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/80 px-5 py-3 text-sm">
      <span className="h-2.5 w-2.5 animate-ping rounded-full bg-cyan-400" />
      <span>Loading FINDORA AI workspace...</span>
    </div>
  </div>
);

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <AppDataProvider>
            <BrowserRouter>
              <Suspense fallback={<RouteLoadingFallback />}>
                <Routes>
                  <Route path="/" element={<LandingPage />} />
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />
                  <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                  <Route path="/dashboard" element={<DashboardPage />} />
                  <Route path="/report/lost" element={<ReportLostPage />} />
                  <Route path="/report/found" element={<ReportFoundPage />} />
                  <Route path="/investigation" element={<InvestigationRoomPage />} />
                  <Route path="/investigation/:caseId" element={<InvestigationRoomPage />} />
                  <Route path="/map" element={<CampusMapPage />} />
                  <Route path="/items/:id" element={<ItemDetailsPage />} />
                  <Route path="/matches/:id" element={<MatchDetailsPage />} />
                  <Route path="/verification" element={<OwnershipVerificationPage />} />
                  <Route path="/verification/:matchId" element={<OwnershipVerificationPage />} />
                  <Route path="/recovery" element={<RecoveryCenterPage />} />
                  <Route path="/notifications" element={<NotificationsPage />} />
                  <Route path="/admin" element={<AdminDashboardPage />} />
                  <Route path="/profile" element={<ProfilePage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Suspense>
              <ToastContainer />
            </BrowserRouter>
          </AppDataProvider>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
};

export default App;
