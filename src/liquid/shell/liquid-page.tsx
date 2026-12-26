import type { ReactNode, Ref } from "react";
import { cn } from "@/lib/utils";

interface LiquidPageProps {
  title?: ReactNode;
  /** One quiet line under the title: a count, a hint. */
  subtitle?: ReactNode;
  /** Buttons on the title row, right-aligned. */
  actions?: ReactNode;
  /** Controls that stay under the header while the content scrolls. */
  toolbar?: ReactNode;
  /** text 46rem (forms) · wide 80rem (default) · full (grids, tables). */
  width?: "text" | "wide" | "full";
  children: ReactNode;
  className?: string;
  /** The scroll container. */
  ref?: Ref<HTMLDivElement>;
  id?: string;
}

/**
 * Standard page of the liquid UI: owns the scrolling, keeps clear of the
 * floating header, lets content slide under it, and sets the title row.
 */
export function LiquidPage({
  title,
  subtitle,
  actions,
  toolbar,
  width = "wide",
  children,
  className,
  ref,
  id,
}: LiquidPageProps) {
  return (
    <div ref={ref} id={id} className="lq-page" data-width={width}>
      <div className={cn("lq-page-body", className)}>
        {(title || actions) && (
          <div className="lq-page-head">
            <div className="min-w-0">
              {title && <h1 className="lq-page-title">{title}</h1>}
              {subtitle && <p className="lq-page-sub">{subtitle}</p>}
            </div>
            {actions && <div className="lq-page-actions">{actions}</div>}
          </div>
        )}
        {toolbar && <div className="lq-page-toolbar">{toolbar}</div>}
        {children}
      </div>
    </div>
  );
}

/** Quiet surface for a group of settings or a table. Not glass on purpose. */
export function LiquidSection({
  title,
  description,
  actions,
  children,
  className,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("lq-section", className)}>
      {(title || actions) && (
        <div className="lq-section-head">
          <div className="min-w-0">
            {title && <h2 className="lq-section-title">{title}</h2>}
            {description && <p className="lq-section-sub">{description}</p>}
          </div>
          {actions && <div className="lq-page-actions">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}
