import * as React from "react"
import { Button as ButtonPrimitive } from "@ui-sdk/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// Restylé pour le portfolio : chaque variante correspond à une classe du site
// (globals.css), qui garde le rendu, les survols et le focus d'origine.
const buttonVariants = cva("", {
  variants: {
    variant: {
      default: "solid-button",
      outline: "outline-button",
      ghost: "",
    },
  },
  defaultVariants: {
    variant: "default",
  },
})

function Button({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<typeof ButtonPrimitive> &
  VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      className={cn(buttonVariants({ variant }), className) || undefined}
      {...props}
    />
  )
}

export { Button, buttonVariants }
