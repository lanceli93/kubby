"use client";

import { useTranslations, useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import { setLocale } from "@/i18n/locale";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LiquidPage, LiquidSection } from "@/liquid/shell/liquid-page";
import { Row, useSettingsToast } from "@/liquid/settings/kit";

export default function LanguagePreferencesPage() {
  const t = useTranslations("settings");
  const router = useRouter();
  const locale = useLocale();
  const toast = useSettingsToast();

  async function handleLocaleChange(newLocale: string) {
    await setLocale(newLocale);
    try {
      const res = await fetch("/api/users/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: newLocale }),
      });
      if (res.ok) {
        toast.show(t("changesSaved"), true);
      } else {
        toast.show(t("failedToSave"), false);
      }
    } catch {
      toast.show(t("somethingWentWrong"), false);
    }
    router.refresh();
  }

  return (
    <LiquidPage title={t("language")} width="text">
      <LiquidSection>
        <Row title={t("language")} desc={t("languageDesc")}>
          <Select value={locale} onValueChange={handleLocaleChange}>
            <SelectTrigger className="h-10 w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="en">English</SelectItem>
              <SelectItem value="zh">中文</SelectItem>
            </SelectContent>
          </Select>
        </Row>
      </LiquidSection>
      {toast.node}
    </LiquidPage>
  );
}
