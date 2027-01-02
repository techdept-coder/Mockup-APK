import { Navigate, Route, Routes } from 'react-router-dom';

import { CheckingSession } from './components/LiveStatus';
import { WidgetSync } from './components/WidgetSync';
import { useStore } from './mock/store';
import { AlertsScreen } from './screens/alerts';
import { AttentionScreen } from './screens/attention';
import { BpmScreen } from './screens/bpm';
import { SignInScreen, SignUpScreen, WelcomeScreen } from './screens/auth';
import { BusinessContextScreen } from './screens/businessContext';
import {
  ArrangeScreen,
  BrandStudioScreen,
  CustomiseScreen,
  GoalsScreen,
  MetricsScreen,
  NotificationsScreen,
  WidgetsScreen,
} from './screens/customise';
import { AddNumbersScreen, SetupScreen } from './screens/onboarding';
import { ConnectPhorestScreen } from './screens/phorest';
import { AllKpisScreen, DashboardScreen, MetricDetailScreen } from './screens/pulse';
import { QuestsScreen } from './screens/quests';
import {
  AbsencesScreen,
  LogAbsenceScreen,
  ReportDetailScreen,
  ReportsScreen,
} from './screens/reports';
import { ReviewReportScreen, ReviewScreen } from './screens/review';
import { SharedReportScreen } from './screens/sharedReport';
import { StellaScreen } from './screens/stella';
import { StylistDetailScreen, StylistScreen } from './screens/stylistReport';
import { TrendsScreen } from './screens/trends';
import { PhoneFrame } from './shell/PhoneFrame';
import { TabShell } from './shell/TabShell';

function HomeRedirect() {
  const { live, session } = useStore();
  if (live?.checking) return <CheckingSession />;
  if (!session) return <Navigate to="/welcome" replace />;
  return <Navigate to={session.isOnboarding ? '/setup' : '/dashboard'} replace />;
}

export function App() {
  return (
    <Routes>
      {/* Opened from a text or email, so it stands alone: no phone frame, no sign-in. */}
      <Route path="/r/:code" element={<SharedReportScreen />} />
      <Route path="*" element={<PhoneApp />} />
    </Routes>
  );
}

function PhoneApp() {
  return (
    <PhoneFrame>
      <WidgetSync />
      <Routes>
        <Route path="/" element={<HomeRedirect />} />
        <Route path="/welcome" element={<WelcomeScreen />} />
        <Route path="/intro" element={<Navigate to="/welcome" replace />} />
        <Route path="/sign-in" element={<SignInScreen />} />
        <Route path="/sign-up" element={<SignUpScreen />} />
        <Route path="/setup" element={<SetupScreen />} />
        <Route path="/add-numbers" element={<AddNumbersScreen />} />
        <Route path="/business-context" element={<BusinessContextScreen />} />
        <Route element={<TabShell />}>
          <Route path="/connect-phorest" element={<ConnectPhorestScreen />} />
          <Route path="/dashboard" element={<DashboardScreen />} />
          <Route path="/dashboard/all" element={<AllKpisScreen />} />
          <Route path="/dashboard/attention" element={<AttentionScreen />} />
          <Route path="/alerts" element={<AlertsScreen />} />
          <Route path="/dashboard/:kpiId" element={<MetricDetailScreen />} />
          <Route path="/quests" element={<QuestsScreen />} />
          <Route path="/trends" element={<TrendsScreen />} />
          <Route path="/trends/bpm" element={<BpmScreen />} />
          <Route path="/stella" element={<StellaScreen />} />
          <Route path="/reports" element={<ReportsScreen />} />
          <Route path="/reports/absences" element={<AbsencesScreen />} />
          <Route path="/reports/log-absence" element={<LogAbsenceScreen />} />
          <Route path="/reports/stylist/:stylistId" element={<StylistScreen />} />
          <Route path="/reports/stylist/:stylistId/:detail" element={<StylistDetailScreen />} />
          <Route path="/reports/:reportId" element={<ReportDetailScreen />} />
          <Route path="/customise" element={<CustomiseScreen />} />
          <Route path="/customise/brand" element={<BrandStudioScreen />} />
          <Route path="/customise/goals" element={<GoalsScreen />} />
          <Route path="/customise/notifications" element={<NotificationsScreen />} />
          <Route path="/customise/widgets" element={<WidgetsScreen />} />
          <Route path="/customise/metrics" element={<MetricsScreen />} />
          <Route path="/customise/metrics/arrange" element={<ArrangeScreen />} />
          <Route path="/review" element={<ReviewScreen />} />
          <Route path="/review/:reportId" element={<ReviewReportScreen />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </PhoneFrame>
  );
}
