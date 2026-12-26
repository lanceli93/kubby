import * as React from "react"

import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "placeholder:text-muted-foreground dark:bg-input/30 border-input w-full min-w-0 rounded-md border bg-transparent px-3 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        "aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
        "liquid:rounded-[0.8rem] liquid:border-transparent liquid:bg-white/[0.055] liquid:shadow-none liquid:hover:bg-white/[0.08] liquid:focus-visible:ring-0 liquid:aria-invalid:shadow-[0_0_0_1.5px_rgba(239,68,68,0.7)]",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
