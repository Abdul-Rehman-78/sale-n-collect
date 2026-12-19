import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

/**
 * List-row primitive (adapted from the shadcn Item pattern). Plain elements, no Radix,
 * ERP tokens: white card surface, subtle border, 16px row radius.
 */
function ItemGroup({ className, ...props }: React.ComponentProps<"ul">) {
  return (
    <ul
      data-slot="item-group"
      className={cn("flex flex-col divide-y divide-[var(--color-border-subtle)]", className)}
      {...props}
    />
  )
}

const itemVariants = cva(
  "group/item flex w-full min-w-0 items-center gap-3 rounded-2xl text-sm transition-colors duration-150 [a]:hover:bg-[color-mix(in_oklab,var(--color-ink)_4%,transparent)]",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        outline: "border border-[var(--color-border-subtle)] bg-card",
        muted: "bg-[var(--color-field)]",
      },
      size: {
        default: "px-3 py-2.5 min-h-11",
        sm: "px-2.5 py-2 min-h-11 sm:min-h-9",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)

function Item({
  className,
  variant = "default",
  size = "default",
  ...props
}: React.ComponentProps<"li"> & VariantProps<typeof itemVariants>) {
  return (
    <li
      data-slot="item"
      data-variant={variant}
      data-size={size}
      className={cn(itemVariants({ variant, size }), className)}
      {...props}
    />
  )
}

function ItemMedia({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="item-media"
      className={cn("flex size-8 shrink-0 items-center justify-center", className)}
      {...props}
    />
  )
}

function ItemContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="item-content"
      className={cn("flex min-w-0 flex-1 flex-col gap-0.5", className)}
      {...props}
    />
  )
}

function ItemTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="item-title"
      className={cn("min-w-0 break-words font-medium leading-snug text-[var(--color-ink)]", className)}
      {...props}
    />
  )
}

function ItemDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="item-description"
      className={cn("min-w-0 break-words text-xs leading-relaxed text-[var(--color-ink-2)]", className)}
      {...props}
    />
  )
}

function ItemActions({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="item-actions"
      className={cn("flex shrink-0 items-center gap-2", className)}
      {...props}
    />
  )
}

function ItemSeparator({ className, ...props }: React.ComponentProps<"li">) {
  return (
    <li
      data-slot="item-separator"
      role="presentation"
      className={cn("h-px w-full bg-[var(--color-border-subtle)]", className)}
      {...props}
    />
  )
}

export {
  Item,
  ItemGroup,
  ItemMedia,
  ItemContent,
  ItemTitle,
  ItemDescription,
  ItemActions,
  ItemSeparator,
  itemVariants,
}
