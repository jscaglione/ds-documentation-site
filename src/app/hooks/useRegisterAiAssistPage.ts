import { useEffect } from "react";
import { useAiAssistPage, type AiAssistPage } from "../contexts/AiAssistContext";

/** Keep the current page's AI Assist targets in sync while the page is mounted. */
export function useRegisterAiAssistPage(page: AiAssistPage | null) {
  const { registerPage } = useAiAssistPage();
  useEffect(() => {
    registerPage(page);
    return () => registerPage(null);
  }, [page, registerPage]);
}
