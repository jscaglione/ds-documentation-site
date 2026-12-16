import { DESIGN_SYSTEMS } from "../design-systems";
import { createBrowserRouter } from "react-router";
import { Layout } from "./components/Layout";
import { AdminLayout } from "./components/AdminLayout";
import { DraftPage } from "./pages/DraftPage";
import { ImportedComponentPage } from "./pages/ImportedComponentPage";
import { AdminPage } from "./pages/AdminPage";
import { LoginPage } from "./pages/LoginPage";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage";
import { ResetPasswordPage } from "./pages/ResetPasswordPage";
import { RequireRole } from "./components/RequireRole";

export const router = createBrowserRouter([
  {
    path: "/login",
    Component: LoginPage,
  },
  {
    path: "/forgot-password",
    Component: ForgotPasswordPage,
  },
  {
    path: "/reset-password",
    Component: ResetPasswordPage,
  },
  {
    path: "/admin",
    Component: AdminLayout,
    children: [
      {
        index: true,
        element: (
          <RequireRole allow={["admin"]}>
            <AdminPage />
          </RequireRole>
        ),
      },
    ],
  },
  {
    path: "/",
    Component: Layout,
    children: [
      ...DESIGN_SYSTEMS.flatMap(ds => ds.routes),
      // Static component routes rank above this param, so /components/button
      // stays the built-in page. Imported slugs use a suffix (button-2).
      { path: "components/:slug", Component: ImportedComponentPage },
      { path: "drafts/:id", Component: DraftPage },
    ],
  },
]);
