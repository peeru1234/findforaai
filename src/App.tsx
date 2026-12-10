import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastContainer } from './components/ToastContainer';
import { AppDataProvider } from './context/AppDataContext';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { CampusMapPage } from './pages/CampusMapPage';
import { DashboardPage } from './pages/DashboardPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { InvestigationRoomPage } from './pages/InvestigationRoomPage';
import { ItemDetailsPage } from './pages/ItemDetailsPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { MatchDetailsPage } from './pages/MatchDetailsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { OwnershipVerificationPage } from './pages/OwnershipVerificationPage';
import { ProfilePage } from './pages/ProfilePage';
import { RecoveryCenterPage } from './pages/RecoveryCenterPage';
import { RegisterPage } from './pages/RegisterPage';
import { ReportFoundPage } from './pages/ReportFoundPage';
import { ReportLostPage } from './pages/ReportLostPage';
import { SettingsPage } from './pages/SettingsPage';

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <AppDataProvider>
            <BrowserRouter>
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
              <ToastContainer />
            </BrowserRouter>
          </AppDataProvider>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
};

export default App;
