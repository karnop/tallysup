"use client";

import { useEffect, useState } from "react";
import { getToken } from "@/lib/auth";
import { LandingPage } from "@/components/LandingPage";

export default function HomePreviewPage() {
  const [hasToken, setHasToken] = useState(false);

  useEffect(() => {
    setHasToken(Boolean(getToken()));
  }, []);

  return <LandingPage isAuthenticated={hasToken} />;
}
