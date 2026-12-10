"use client"

import * as React from "react"
import * as TabsPrimitive from "@ui-sdk/react/tabs"

// Restylé pour le portfolio : l'apparence vient des classes du site
// (.notion-views).

function Tabs({ ...props }: React.ComponentProps<typeof TabsPrimitive.Tabs>) {
  return <TabsPrimitive.Tabs {...props} />
}

function TabsList({
  ...props
}: React.ComponentProps<typeof TabsPrimitive.TabsList>) {
  return <TabsPrimitive.TabsList {...props} />
}

function TabsTrigger({
  ...props
}: React.ComponentProps<typeof TabsPrimitive.TabsTab>) {
  return <TabsPrimitive.TabsTab {...props} />
}

function TabsContent({
  ...props
}: React.ComponentProps<typeof TabsPrimitive.TabsPanel>) {
  return <TabsPrimitive.TabsPanel {...props} />
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
