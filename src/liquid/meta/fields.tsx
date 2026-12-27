"use client";

import { useId, useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ExternalLink, Undo2, X } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

interface FieldProps {
  label: string;
  /** Changed since the last save; shows a dot and an undo button. */
  dirty?: boolean;
  onUndo?: () => void;
  /** Empty and worth filling in. */
  missing?: boolean;
  error?: string;
  /** Quiet read-only text on the right of the label. */
  hint?: ReactNode;
  className?: string;
}

/** A tile with its label inside: every value lines up on the same grid. */
export function Field({ label, dirty, onUndo, missing, error, hint, className, htmlFor, children }: FieldProps & { htmlFor?: string; children: ReactNode }) {
  const t = useTranslations("metaEdit");
  return (
    <div className={cn("mt-field", className)} data-dirty={dirty || undefined} data-missing={missing || undefined} data-error={error ? "" : undefined}>
      <div className="mt-field-top">
        <label htmlFor={htmlFor}>{label}</label>
        {error ? <em role="alert">{error}</em> : missing ? <em>{t("missing")}</em> : hint && <span>{hint}</span>}
        {dirty && onUndo && (
          <button type="button" onClick={onUndo} title={t("undo")} aria-label={`${t("undo")} ${label}`} className="mt-undo">
            <Undo2 />
          </button>
        )}
      </div>
      {children}
    </div>
  );
}

type TextProps = FieldProps & {
  value: string;
  onChange: (v: string) => void;
  /** Opens in a new tab, next to the value. */
  link?: string | null;
} & Pick<InputHTMLAttributes<HTMLInputElement>, "type" | "placeholder" | "step" | "min" | "max" | "inputMode" | "maxLength">;

export function TextField({ value, onChange, link, type = "text", placeholder, step, min, max, inputMode, maxLength, ...field }: TextProps) {
  const id = useId();
  const t = useTranslations("metaEdit");
  return (
    <Field {...field} htmlFor={id}>
      <div className="flex items-center">
        <input
          id={id}
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={field.error ? true : undefined}
          data-empty={!value || undefined}
          autoComplete="off"
          {...{ placeholder, step, min, max, inputMode, maxLength }}
        />
        {link && (
          <a href={link} target="_blank" rel="noreferrer" aria-label={`${t("openLink")} ${field.label}`} title={t("openLink")} className="mt-field-link">
            <ExternalLink />
          </a>
        )}
      </div>
    </Field>
  );
}

export function AreaField({ value, onChange, rows, ...field }: FieldProps & { value: string; onChange: (v: string) => void; rows: number }) {
  const id = useId();
  return (
    <Field {...field} htmlFor={id}>
      <textarea id={id} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

export function SelectField({ value, onChange, options, ...field }: FieldProps & { value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  const id = useId();
  return (
    <Field {...field} htmlFor={id}>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="mt-select">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" align="start">
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

/** Values as chips with the text field at the end of the line. */
export function ChipField({ values, onChange, suggestions, picks, ...field }: FieldProps & {
  values: string[];
  onChange: (v: string[]) => void;
  /** Known values, offered while typing. */
  suggestions?: string[];
  /** Short fixed vocabulary, always visible underneath. */
  picks?: string[];
}) {
  const id = useId();
  const t = useTranslations("metaEdit");
  const [text, setText] = useState("");
  const [at, setAt] = useState(-1);
  const [focused, setFocused] = useState(false);
  const needle = text.trim().toLowerCase();
  const found = needle
    ? (suggestions ?? [])
        .filter((s) => !values.includes(s) && s.toLowerCase().includes(needle))
        .sort((a, b) => Number(b.toLowerCase().startsWith(needle)) - Number(a.toLowerCase().startsWith(needle)))
        .slice(0, 8)
    : [];
  const open = focused && found.length > 0;
  const add = (raw: string) => {
    const next = raw
      .split(/[,，、;；\n]/)
      .map((s) => s.trim())
      .filter((s, i, all) => s && !values.includes(s) && all.indexOf(s) === i);
    if (next.length) onChange([...values, ...next]);
    setText("");
    setAt(-1);
  };
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      add(open && at >= 0 ? found[at] : text);
    } else if (e.key === "Backspace" && !text && values.length) {
      onChange(values.slice(0, -1));
    } else if (open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      const n = found.length + 1; // one extra stop for "what I typed"
      const d = e.key === "ArrowDown" ? 1 : -1;
      setAt((i) => ((i + 1 + d + n) % n) - 1);
    } else if (e.key === "Escape" && text) setText("");
  };
  const rest = picks?.filter((p) => !values.includes(p));
  return (
    <Field {...field} htmlFor={id}>
      <div className="mt-chips" onClick={(e) => e.target === e.currentTarget && document.getElementById(id)?.focus()}>
        {values.map((v) => (
          <span key={v} className="mt-chip" title={v}>
            <span>{v}</span>
            <button type="button" aria-label={`${t("remove")} ${v}`} onClick={() => onChange(values.filter((x) => x !== v))}>
              <X />
            </button>
          </span>
        ))}
        <span className="relative min-w-32 flex-1">
          <input
            id={id}
            value={text}
            role="combobox"
            aria-expanded={open || (focused && !!text)}
            aria-controls={`${id}-list`}
            autoComplete="off"
            placeholder={t("addMore")}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              setFocused(false);
              if (text.trim()) add(text);
            }}
            onChange={(e) => {
              setAt(-1);
              if (/[,，、;；]$/.test(e.target.value)) add(e.target.value);
              else setText(e.target.value);
            }}
            onKeyDown={key}
          />
          {open && (
            <div id={`${id}-list`} role="listbox" className="mt-suggest w-60">
              {found.map((s, i) => (
                <button key={s} type="button" role="option" aria-selected={i === at} tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => add(s)}>
                  {s}
                </button>
              ))}
            </div>
          )}
        </span>
      </div>
      {!!rest?.length && (
        <div className="mt-picks">
          {rest.map((p) => (
            <button key={p} type="button" onClick={() => onChange([...values, p])}>
              {p}
            </button>
          ))}
        </div>
      )}
    </Field>
  );
}
