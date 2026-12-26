"use client";

import { useState, useEffect } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LiquidPage, LiquidSection } from "@/liquid/shell/liquid-page";
import { Field, SaveRow } from "@/liquid/settings/kit";

interface NetworkingSettings {
  port: number;
  runtime: { port: number };
  isDocker: boolean;
}

export default function NetworkingSettingsPage() {
  const t = useTranslations("dashboard");
  const tc = useTranslations("common");

  const [settings, setSettings] = useState<NetworkingSettings | null>(null);
  const [portStr, setPortStr] = useState("8665");
  const [saving, setSaving] = useState(false);
  const [restartRequired, setRestartRequired] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/settings/networking")
      .then((r) => r.json())
      .then((data: NetworkingSettings) => {
        setSettings(data);
        setPortStr(String(data.port));
      })
      .catch(console.error);
  }, []);

  const portNum = parseInt(portStr, 10);
  const portValid = !isNaN(portNum) && portNum >= 1024 && portNum <= 65535;
  const hasChanges = settings !== null && portValid && portNum !== settings.port;

  const handleSave = async () => {
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/settings/networking", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ port: portNum }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save");
        return;
      }
      if (data.restartRequired) {
        setRestartRequired(true);
        setSettings((prev) => (prev ? { ...prev, port: portNum } : prev));
      }
    } catch {
      setError("Failed to save");
    } finally {
      setSaving(false);
    }
  };

  if (!settings) {
    return (
      <LiquidPage title={t("networking")} width="text">
        <p className="text-[var(--lq-text-2)]">{tc("loading")}...</p>
      </LiquidPage>
    );
  }

  const isDocker = settings.isDocker;
  const configDiffers = restartRequired || settings.runtime.port !== settings.port;

  return (
    <LiquidPage title={t("networking")} width="text">
      {isDocker && (
        <p className="flex items-center gap-2.5 rounded-[1.1rem] bg-white/[0.055] px-4 py-3 text-[0.9rem] text-[var(--lq-text-2)]">
          <Info className="h-4 w-4 shrink-0" />
          {t("networkingDockerMode")}
        </p>
      )}
      {configDiffers && !isDocker && (
        <p className="flex items-center gap-2.5 rounded-[1.1rem] bg-amber-400/10 px-4 py-3 text-[0.9rem] text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {t("networkingRestartRequired")}
        </p>
      )}

      <LiquidSection title={t("networkingServerSettings")}>
        <div className="flex flex-col gap-5">
          <Field label={t("networkingCurrentlyListening")}>
            <div className="flex h-10 items-center rounded-[0.8rem] bg-white/[0.03] px-3.5 font-mono text-[0.9rem] text-[var(--lq-text-2)]">
              0.0.0.0:{settings.runtime.port}
            </div>
          </Field>
          <Field label={t("networkingPort")} hint={t("networkingPortHelp")}>
            <Input
              type="number"
              min={1024}
              max={65535}
              value={portStr}
              onChange={(e) => {
                setPortStr(e.target.value);
                setError("");
              }}
              disabled={isDocker}
              aria-invalid={!portValid || undefined}
              className="h-10 font-mono"
            />
          </Field>
          {error && <p className="text-[0.9rem] text-destructive">{error}</p>}
          {!isDocker && (
            <SaveRow>
              <Button onClick={handleSave} disabled={saving || !hasChanges || !portValid}>
                {saving ? "..." : tc("save")}
              </Button>
            </SaveRow>
          )}
        </div>
      </LiquidSection>
    </LiquidPage>
  );
}
