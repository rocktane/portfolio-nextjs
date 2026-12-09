"use client"

import * as React from "react"
import {
  ToggleGroup as ToggleGroupPrimitive,
  Toggle as TogglePrimitive,
} from "@ui-sdk/react/toggle"

// Restylé pour le portfolio : l'apparence vient des classes du site
// (.view-switch).

function ToggleGroup({
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive>) {
  return <ToggleGroupPrimitive {...props} />
}

function ToggleGroupItem({
  ...props
}: React.ComponentProps<typeof TogglePrimitive>) {
  return <TogglePrimitive {...props} />
}

export { ToggleGroup, ToggleGroupItem }
