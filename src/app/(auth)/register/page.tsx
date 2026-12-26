"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AuthPanel } from "@/liquid/settings/auth";

export default function RegisterPage() {
  const router = useRouter();
  const t = useTranslations("auth");

  // POST /api/users is admin-only once a first user exists, so the open
  // registration form is a dead end after setup (it 403s). Redirect to the
  // first-run wizard when setup hasn't happened yet, otherwise show a
  // friendly "ask your admin" state instead of a form that can't succeed.
  const [status, setStatus] = useState<"checking" | "needsSetup" | "disabled">("checking");

  useEffect(() => {
    fetch("/api/setup/status")
      .then((r) => r.json())
      .then((d) => {
        if (d.needsSetup) {
          router.replace("/setup");
          setStatus("needsSetup");
        } else {
          setStatus("disabled");
        }
      })
      .catch(() => setStatus("disabled"));
  }, [router]);

  // Still checking, or redirecting to /setup — render nothing to avoid a
  // flash of a form that would 403 anyway.
  if (status === "checking" || status === "needsSetup") {
    return <div className="h-full" />;
  }

  return (
    <AuthPanel className="items-center text-center">
      <p className="text-[1.05rem] font-medium">{t("registrationDisabled")}</p>
      <p className="-mt-2 text-[0.93rem] text-[var(--lq-text-2)]">{t("askAdminCreateAccount")}</p>
      <Link href="/login" className="text-[0.88rem] font-medium text-primary hover:underline">
        {t("backToSignIn")}
      </Link>
    </AuthPanel>
  );
}
