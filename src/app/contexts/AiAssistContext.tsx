import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { AiSectionId } from "../lib/aiAssist";

export interface AiAssistTarget {
  id: AiSectionId;
  label: string;
  read: () => string;
  write: (value: string) => void;
}

export interface AiAssistPage {
  pageTitle: string;
  designSystem?: string;
  section?: string;
  props?: { name: string; type: string; defaultValue?: string; options?: string[] }[];
  figma?: {
    nodeName?: string;
    nodeType?: string;
    nodeDescription?: string;
    componentProps?: { name: string; type: string; defaultValue?: string; options?: string[] }[];
  };
  targets: AiAssistTarget[];
}

interface AiAssistContextValue {
  page: AiAssistPage | null;
  registerPage: (page: AiAssistPage | null) => void;
}

const AiAssistContext = createContext<AiAssistContextValue>({
  page: null,
  registerPage: () => {},
});

export function AiAssistProvider({ children }: { children: ReactNode }) {
  const [page, setPage] = useState<AiAssistPage | null>(null);
  const registerPage = useCallback((next: AiAssistPage | null) => {
    setPage(next);
  }, []);
  const value = useMemo(() => ({ page, registerPage }), [page, registerPage]);
  return <AiAssistContext.Provider value={value}>{children}</AiAssistContext.Provider>;
}

export function useAiAssistPage() {
  return useContext(AiAssistContext);
}
