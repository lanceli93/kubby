"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LiquidPage, LiquidSection } from "@/liquid/shell/liquid-page";
import { Field, Row, Rows, SaveRow, useSettingsToast } from "@/liquid/settings/kit";

export default function ProfilePage() {
  const { data: session, update } = useSession();
  const t = useTranslations("settings");
  const tCommon = useTranslations("common");
  const [displayName, setDisplayName] = useState(session?.user?.name || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const toast = useSettingsToast();
  const showToast = toast.show;

  async function handleProfileSave(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch("/api/users/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName }),
      });
      if (res.ok) {
        // The JWT's `name` is frozen at sign-in — tell next-auth to patch it
        // into the token so the header/sidebar update without a re-login.
        await update({ name: displayName || session?.user?.email || "" });
        showToast(t("changesSaved"), true);
      } else {
        let message = t("failedToSave");
        try {
          const data = await res.json();
          if (data?.error) message = data.error;
        } catch {
          // ignore — fall back to generic message
        }
        showToast(message, false);
      }
    } catch {
      showToast(t("somethingWentWrong"), false);
    }
  }

  async function handlePasswordChange(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      showToast(t("passwordsDoNotMatch"), false);
      return;
    }
    try {
      const res = await fetch("/api/users/me/password", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      if (res.ok) {
        showToast(t("passwordUpdated"), true);
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      } else {
        const data = await res.json();
        showToast(data.error || t("failedToUpdatePassword"), false);
      }
    } catch {
      showToast(t("somethingWentWrong"), false);
    }
  }

  const initials = session?.user?.name
    ?.split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2) || "U";

  return (
    <LiquidPage title={t("profile")} width="text">
      <LiquidSection>
        <form onSubmit={handleProfileSave} className="flex flex-col gap-5">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-white/[0.12] text-xl font-semibold text-white">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="truncate text-[1.08rem] font-semibold">{session?.user?.name || session?.user?.email}</p>
              <p className="mt-0.5 text-[0.84rem] text-[var(--lq-text-2)]">
                {session?.user?.isAdmin ? t("administrator") : t("user")}
              </p>
            </div>
          </div>
          <Field label={t("displayName")}>
            <Input type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="h-10" />
          </Field>
          <Rows>
            <Row title={t("username")} desc={t("usernameChangeHint")}>
              <span className="max-w-[14rem] truncate text-[0.93rem] text-[var(--lq-text-2)]">{session?.user?.email}</span>
            </Row>
          </Rows>
          <SaveRow>
            <Button type="submit">{tCommon("save")}</Button>
          </SaveRow>
        </form>
      </LiquidSection>

      <LiquidSection title={t("changePassword")}>
        <form onSubmit={handlePasswordChange} className="flex flex-col gap-4">
          <Field label={t("currentPassword")}>
            <Input
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="h-10"
              required
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("newPassword")}>
              <Input
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="h-10"
                required
              />
            </Field>
            <Field label={t("confirmNewPassword")}>
              <Input
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="h-10"
                required
              />
            </Field>
          </div>
          <SaveRow>
            <Button type="submit" variant="outline">{tCommon("save")}</Button>
          </SaveRow>
        </form>
      </LiquidSection>

      {toast.node}
    </LiquidPage>
  );
}
