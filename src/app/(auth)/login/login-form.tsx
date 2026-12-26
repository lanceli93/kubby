"use client";

import { Suspense, useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { setLocale } from "@/i18n/locale";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/liquid/settings/kit";
import { AuthPanel } from "@/liquid/settings/auth";

export function LoginForm() {
  return (
    <Suspense>
      <LoginFormInner />
    </Suspense>
  );
}

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Sanitize callbackUrl to pathname only — proxy may set absolute URL with 0.0.0.0 host
  const rawCallbackUrl = searchParams.get("callbackUrl") || "/";
  const callbackUrl = (() => {
    try {
      const url = new URL(rawCallbackUrl, window.location.origin);
      return url.pathname + url.search + url.hash;
    } catch {
      return "/";
    }
  })();
  const t = useTranslations("auth");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // Registration is admin-only once a first user exists — showing "Register"
  // then is a dead end (POST /api/users 403s). Only offer it pre-setup.
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);

  useEffect(() => {
    fetch("/api/setup/status")
      .then((r) => r.json())
      .then((d) => setNeedsSetup(!!d.needsSetup))
      .catch(() => setNeedsSetup(false));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const result = await signIn("credentials", {
      username,
      password,
      redirect: false,
    });

    setLoading(false);

    if (result?.error) {
      setError(t("invalidCredentials"));
    } else {
      // Restore user's locale preference after login
      try {
        const meRes = await fetch("/api/users/me");
        if (meRes.ok) {
          const userData = await meRes.json();
          if (userData.locale) {
            await setLocale(userData.locale);
          }
        }
      } catch {
        // Ignore locale restore errors
      }
      router.push(callbackUrl);
      router.refresh();
    }
  }

  return (
    <AuthPanel>
      <p className="-mt-2 text-center text-[0.93rem] text-[var(--lq-text-2)]">{t("signInToAccount")}</p>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Field label={t("username")}>
          <Input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder={t("enterUsername")}
            className="h-11"
            autoComplete="username"
            autoFocus
            required
          />
        </Field>

        <Field label={t("password")}>
          <div className="relative">
            <Input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t("enterPassword")}
              className="h-11 pr-11"
              autoComplete="current-password"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={t("password")}
              aria-pressed={showPassword}
              className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-[var(--lq-text-3)] transition-colors hover:text-foreground"
            >
              {showPassword ? <Eye className="h-[1.1rem] w-[1.1rem]" /> : <EyeOff className="h-[1.1rem] w-[1.1rem]" />}
            </button>
          </div>
        </Field>

        {error && (
          <p className="text-[0.9rem] text-destructive" role="alert">
            {error}
          </p>
        )}

        <Button type="submit" disabled={loading} className="mt-1 h-11 w-full text-[0.95rem]">
          {loading ? t("signingIn") : t("signIn")}
        </Button>
      </form>

      {needsSetup === true ? (
        <Link href="/setup" className="text-center text-[0.88rem] font-medium text-primary hover:underline">
          {t("goToSetup")}
        </Link>
      ) : needsSetup === false ? (
        <p className="text-center text-[0.84rem] text-[var(--lq-text-3)]">{t("accountsCreatedByAdmin")}</p>
      ) : null}
    </AuthPanel>
  );
}
