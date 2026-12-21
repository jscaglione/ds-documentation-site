import { RouterProvider } from "react-router";
import { router } from "./routes";
import { AuthProvider } from "./contexts/AuthContext";
import { SiteSettingsProvider } from "./contexts/SiteSettingsContext";
import { ThemeProvider } from "./contexts/ThemeContext";
import { MainNavigationProvider } from "./contexts/MainNavigationContext";

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <SiteSettingsProvider>
          <MainNavigationProvider>
            <RouterProvider router={router} />
          </MainNavigationProvider>
        </SiteSettingsProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
