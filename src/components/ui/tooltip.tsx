"use client"

import * as React from "react"
import * as TooltipPrimitive from "@ui-sdk/react/tooltip"
import { cn } from "cn"

function Tooltip({
  delay = 0,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Tooltip>) {
  return <TooltipPrimitive.Tooltip delay={delay} {...props} />
}

function TooltipTrigger({
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.TooltipTrigger>) {
  return <TooltipPrimitive.TooltipTrigger {...props} />
}

// Restylé pour le portfolio : l'apparence vient des classes du site
// (.view-switch-tooltip), sans flèche.
function TooltipContent({
  className,
  side = "top",
  sideOffset = 4,
  align = "center",
  alignOffset = 0,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.TooltipContent>) {
  return (
    <TooltipPrimitive.TooltipContent
      side={side}
      sideOffset={sideOffset}
      align={align}
      alignOffset={alignOffset}
      className={cn("outline-none", className)}
      {...props}
    />
  )
}

export { Tooltip, TooltipContent, TooltipTrigger }
