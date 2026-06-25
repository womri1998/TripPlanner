"use client";

import { AuthProvider } from "@/src/components/auth/AuthProvider";
import { ToastProvider } from "@/src/components/feedback/ToastProvider";
import { AppNav } from "@/src/components/AppNav";

/**
 * Client-side application shell: authentication context, transient toast
 * notifications, the global top nav, and the account modal (rendered by
 * AuthProvider). Wraps every route.
 */
export function Providers({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <AuthProvider>
      <ToastProvider>
        <AppNav />
        <div className="app-main">{children}</div>
      </ToastProvider>
    </AuthProvider>
  );
}
