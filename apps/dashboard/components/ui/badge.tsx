import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-full border border-transparent px-2.5 py-0.5 text-xs font-medium transition-colors [&>svg]:pointer-events-none [&>svg]:size-3",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground [a]:hover:opacity-90",
        secondary:
          "bg-secondary text-secondary-foreground [a]:hover:opacity-90",
        outline:
          "border-border text-foreground bg-transparent [a]:hover:bg-accent",
        destructive:
          "bg-badge-error-bg text-badge-error-text [a]:hover:opacity-90",
        success:
          "bg-badge-success-bg text-badge-success-text [a]:hover:opacity-90",
        warning:
          "bg-badge-warning-bg text-badge-warning-text [a]:hover:opacity-90",
        error:
          "bg-badge-error-bg text-badge-error-text [a]:hover:opacity-90",
        info:
          "bg-badge-info-bg text-badge-info-text [a]:hover:opacity-90",
        neutral:
          "bg-badge-neutral-bg text-badge-neutral-text [a]:hover:opacity-90",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
)

function Badge({
  className,
  variant = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant }), className),
      },
      props,
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  })
}

export { Badge, badgeVariants }
