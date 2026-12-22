import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "#/lib/utils"
import { Slot } from "radix-ui"

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-full text-sm font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive-line [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        // Only inside a confirmation.
        destructive:
          "border border-destructive-line bg-destructive-soft text-destructive-text hover:bg-destructive-soft/80",
        outline:
          "border border-input bg-transparent hover:bg-accent hover:text-accent-foreground",
        // The way to a confirmation of something destructive: red text only.
        danger:
          "border border-input bg-transparent text-destructive-text hover:bg-accent",
        secondary:
          "border border-input bg-background text-secondary-foreground hover:bg-accent",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-brand underline-offset-4 hover:underline",
      },
      size: {
        default: "h-(--control-h) px-4 has-[>svg]:px-3 max-md:h-10",
        xs: "h-6 gap-1 px-2 text-xs max-md:h-8 max-md:px-3 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 px-3 max-md:h-10",
        lg: "h-10 px-6 has-[>svg]:px-4",
        icon: "size-(--control-h) max-md:size-10",
        // One icon size everywhere: 16px, also in the 24px button.
        "icon-xs": "size-6 max-md:size-8",
        "icon-sm": "size-8 max-md:size-10",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
