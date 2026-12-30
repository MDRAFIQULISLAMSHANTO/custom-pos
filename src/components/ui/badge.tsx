import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

// Status pill (DESIGN.md §7): soft fill + state text color.
const badgeVariants = cva(
  "group/badge inline-flex h-6 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2.5 font-display text-[13px] leading-none font-medium tracking-[-0.01em] whitespace-nowrap transition-all focus-visible:ring-[3px] focus-visible:ring-ring/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-primary-soft text-foreground",
        secondary: "bg-band text-foreground",
        muted: "bg-band text-foreground",
        success: "bg-success-soft text-success-text has-[>svg]:before:hidden before:size-1.5 before:shrink-0 before:rounded-full before:bg-current",
        warning: "bg-warning-soft text-warning-text has-[>svg]:before:hidden before:size-1.5 before:shrink-0 before:rounded-full before:bg-current",
        danger: "bg-danger-soft text-danger-text has-[>svg]:before:hidden before:size-1.5 before:shrink-0 before:rounded-full before:bg-current",
        destructive: "bg-danger-soft text-danger-text has-[>svg]:before:hidden before:size-1.5 before:shrink-0 before:rounded-full before:bg-current",
        info: "bg-info-soft text-info-text has-[>svg]:before:hidden before:size-1.5 before:shrink-0 before:rounded-full before:bg-current",
        outline: "border-border text-foreground",
        ghost: "hover:bg-muted hover:text-muted-foreground",
        link: "text-foreground underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
