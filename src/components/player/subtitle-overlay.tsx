"use client";

interface SubtitleOverlayProps {
  lines: string[];
  /** Lift above the bottom control bar while controls are visible */
  raised: boolean;
}

// Layered outline + soft drop shadow: readable on bright frames without a heavy box
const TEXT_SHADOW = [
  "0 0 2px rgba(0,0,0,0.95)",
  "0 0 4px rgba(0,0,0,0.9)",
  "1px 1px 2px rgba(0,0,0,0.95)",
  "-1px -1px 2px rgba(0,0,0,0.95)",
  "1px -1px 2px rgba(0,0,0,0.95)",
  "-1px 1px 2px rgba(0,0,0,0.95)",
  "0 2px 8px rgba(0,0,0,0.6)",
].join(", ");

export function SubtitleOverlay({ lines, raised }: SubtitleOverlayProps) {
  return (
    <div
      className={`pointer-events-none absolute inset-x-0 flex justify-center px-4 transition-[bottom] duration-300 ease-out ${
        raised ? "bottom-[8.5rem] lg:bottom-[7rem]" : "bottom-4 md:bottom-10"
      }`}
      aria-live="off"
    >
      {lines.length > 0 && (
        <div className="flex max-w-[80%] flex-col items-center gap-1 text-center">
          {lines.map((line, i) => (
            <span
              key={i}
              className="whitespace-pre-line rounded-md bg-black/35 px-[0.4em] py-[0.05em] font-medium leading-snug text-white"
              style={{ fontSize: "clamp(15px, min(2.6vw, 5vh), 44px)", textShadow: TEXT_SHADOW }}
            >
              {line}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
