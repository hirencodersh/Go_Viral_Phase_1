import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { useEffect } from "react";
import { AuthProvider } from "./features/auth/AuthContext";
import { ForgotPasswordPage } from "./features/auth/pages/ForgotPasswordPage";
import { LoginPage } from "./features/auth/pages/LoginPage";
import { RegisterPage } from "./features/auth/pages/RegisterPage";
import { ResetPasswordPage } from "./features/auth/pages/ResetPasswordPage";
import { VerifyEmailPage } from "./features/auth/pages/VerifyEmailPage";
import { AgeRestrictedPage } from "./features/auth/pages/AgeRestrictedPage";
import { DashboardPage } from "./features/dashboard/DashboardPage";
import { ProfilePage } from "./features/profile/pages/ProfilePage";
import { ExplorePage } from "./features/posts/pages/ExplorePage";
import { GuestRoute } from "./routes/GuestRoute";
import { ProtectedRoute } from "./routes/ProtectedRoute";
import NotFoundPage from "./pages/NotFoundPage";
import { ToastViewport } from "./components/ui/ToastViewport";
import { FollowStateProvider } from "./features/profile/FollowStateContext";

const LAST_PROFILE_ROUTE_KEY = "socially:last-profile-route";

function RememberProfileRoute() {
  const { pathname } = useLocation();

  useEffect(() => {
    if (!/^\/profile(?:\/[^/]+)?$/.test(pathname)) return;
    try {
      window.sessionStorage.setItem(LAST_PROFILE_ROUTE_KEY, pathname);
    } catch {
      // The profile route itself still works when storage is unavailable.
    }
  }, [pathname]);

  return null;
}

function HomeRedirect() {
  let destination = "/dashboard";
  try {
    const previousProfileRoute = window.sessionStorage.getItem(LAST_PROFILE_ROUTE_KEY);
    if (previousProfileRoute && /^\/profile(?:\/[^/]+)?$/.test(previousProfileRoute)) {
      destination = previousProfileRoute;
    }
  } catch {
    // Fall back to the dashboard when session storage is unavailable.
  }
  return <Navigate to={destination} replace />;
}

function IndexPageRedirect() {
  const location = useLocation();
  const hasResetToken = new URLSearchParams(location.search).has("token");

  if (hasResetToken) {
    return (
      <Navigate
        to={{
          pathname: "/reset-password",
          search: location.search,
          hash: location.hash,
        }}
        replace
      />
    );
  }

  return <Navigate to="/" replace />;
}

function App() {
  return (
    <BrowserRouter>
      <RememberProfileRoute />
      <ToastViewport />
      <AuthProvider>
        <FollowStateProvider>
          <Routes>
            <Route path="/dashboard/age-restricted" element={<AgeRestrictedPage />} />
            <Route path="/age-restricted" element={<Navigate to="/dashboard/age-restricted" replace />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route element={<GuestRoute />}>
              <Route path="/verify-email" element={<VerifyEmailPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            </Route>
            <Route element={<ProtectedRoute />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/explore" element={<ExplorePage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/profile/:userId" element={<ProfilePage />} />
            </Route>
            <Route path="/index.html" element={<IndexPageRedirect />} />
            <Route path="/" element={<HomeRedirect />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </FollowStateProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
