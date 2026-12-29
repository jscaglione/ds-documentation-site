import { useState } from "react";
import { Outlet } from "react-router";
import { TopBar } from "./TopBar";
import { EditModeProvider } from "../contexts/EditModeContext";
import { SetupWizardHost } from "./SetupWizardHost";
import { AccountApprovalBanner } from "./AccountApprovalBanner";
import { BrandingHead } from "./BrandingHead";

export function AdminLayout() {
  return (
    <EditModeProvider>
      <SetupWizardHost>
        <AdminLayoutInner />
      </SetupWizardHost>
    </EditModeProvider>
  );
}

function AdminLayoutInner() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen" style={{ background: "var(--background)" }}>
      <BrandingHead />
      <TopBar
        onMobileMenuToggle={() => setMobileMenuOpen(v => !v)}
        isMobileMenuOpen={mobileMenuOpen}
      />
      <div className="pt-14">
        <AccountApprovalBanner />
        <Outlet />
      </div>
    </div>
  );
}
