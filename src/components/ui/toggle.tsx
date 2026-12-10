"use client"

import * as React from "react"
import { Toggle as TogglePrimitive } from "@ui-sdk/react/toggle"

// Restylé pour le portfolio : l'apparence vient des classes du site.
function Toggle({ ...props }: React.ComponentProps<typeof TogglePrimitive>) {
  return <TogglePrimitive {...props} />
}

export { Toggle }
