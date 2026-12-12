"use client";

import { useEffect, useState, useCallback } from "react";
import { AuthUser, clearToken, fetchCurrentUser } from "@/lib/auth";
import { LandingPage } from "@/components/LandingPage";
import { Workspace } from "@/components/Workspace";

export default function RootPage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let mounted = true;
    fetchCurrentUser().then((u) => {
      if (!mounted) return;
      setUser(u);
      setChecking(false);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const handleLogout = useCallback(() => {
    clearToken();
    setUser(null);
  }, []);

  if (checking) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-surface-page">
        <div className="text-sm text-text-muted">Loading Lekha Desk...</div>
      </main>
    );
  }

  if (!user) {
    return <LandingPage />;
  }

  return <Workspace user={user} onLogout={handleLogout} />;
}
