import { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AppLayout, PublicLayout } from "./components/Layouts";
import { Spinner } from "./components/ui";
import { GuestOnly, RequireAuth, useAuth } from "./lib/auth";
import { ForgotPassword, Login, ResetPassword, Signup } from "./pages/Auth";
import Discover from "./pages/Discover";
import EditProfile from "./pages/EditProfile";
import Landing from "./pages/Landing";
import Messages from "./pages/Messages";
import MyProfile from "./pages/MyProfile";
import Onboarding from "./pages/Onboarding";
import ProfileView from "./pages/ProfileView";
import Settings from "./pages/Settings";
import { About, Feedback, Guidelines, Help, NotFound, Privacy } from "./pages/Static";

/** Info pages and 404 look right whether or not you're signed in. */
function Adaptive() {
  const { session, loading } = useAuth();
  if (loading) return <div className="grid min-h-screen place-items-center"><Spinner label="Loading" /></div>;
  return session?.onboarding_completed ? <AppLayout /> : <PublicLayout />;
}

export default function App() {
  // Scale rem-based sizes with the screen so every page fills large / zoomed-out windows.
  // 16px up to ~1700px wide, then grows (same rule the landing page already used).
  useEffect(() => {
    const root = document.documentElement;
    root.style.fontSize = "clamp(16px, 0.95vw, 40px)";
    return () => { root.style.fontSize = ""; };
  }, []);
  return (
    <Routes>
      <Route element={<PublicLayout wide />}>
        <Route path="/" element={<Landing />} />
      </Route>
      <Route element={<PublicLayout />}>
        <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="/signup" element={<GuestOnly><Signup /></GuestOnly>} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
      </Route>
      <Route path="/onboarding" element={<RequireAuth onboarded={false}><Onboarding /></RequireAuth>} />
      <Route element={<RequireAuth><AppLayout /></RequireAuth>}>
        <Route path="/discover" element={<Discover />} />
        <Route path="/profiles/:id" element={<ProfileView />} />
        <Route path="/messages" element={<Messages />} />
        <Route path="/messages/:conversationId" element={<Messages />} />
        <Route path="/my-profile" element={<MyProfile />} />
        <Route path="/edit-profile" element={<EditProfile />} />
        <Route path="/settings" element={<Settings />} />
      </Route>
      <Route element={<Adaptive />}>
        <Route path="/about" element={<About />} />
        <Route path="/help" element={<Help />} />
        <Route path="/feedback" element={<Feedback />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/community-guidelines" element={<Guidelines />} />
        <Route path="/home" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}