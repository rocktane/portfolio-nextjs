"use client"

import * as React from "react"
import * as SegmentedControlPrimitive from "@ui-sdk/react/segmented-control"

// Absent du registre shadcn (base UI SDK) : écrit sur le modèle des autres
// composants. L'apparence vient des classes du site (.theme-toggle,
// .catalog-filters).

function SegmentedControl({
  ...props
}: React.ComponentProps<typeof SegmentedControlPrimitive.SegmentedControl>) {
  return <SegmentedControlPrimitive.SegmentedControl {...props} />
}

function SegmentedControlItem({
  ...props
}: React.ComponentProps<
  typeof SegmentedControlPrimitive.SegmentedControlItem
>) {
  return <SegmentedControlPrimitive.SegmentedControlItem {...props} />
}

function SegmentedControlIndicator({
  ...props
}: React.ComponentProps<
  typeof SegmentedControlPrimitive.SegmentedControlIndicator
>) {
  return <SegmentedControlPrimitive.SegmentedControlIndicator {...props} />
}

export { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem }
