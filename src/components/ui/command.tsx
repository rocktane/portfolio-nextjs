"use client"

import * as React from "react"
import * as CommandPrimitive from "@ui-sdk/react/command"
import { cn } from "cn"

// Restylé pour le portfolio : l'apparence vient des classes du site
// (.command-search, .command-results, .command-empty).

function Command({
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Command>) {
  return <CommandPrimitive.Command {...props} />
}

function CommandInput({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.CommandInput>) {
  return (
    <CommandPrimitive.CommandInput
      className={cn("outline-none", className)}
      {...props}
    />
  )
}

function CommandList({
  ...props
}: React.ComponentProps<typeof CommandPrimitive.CommandList>) {
  return <CommandPrimitive.CommandList {...props} />
}

function CommandEmpty({
  ...props
}: React.ComponentProps<typeof CommandPrimitive.CommandEmpty>) {
  return <CommandPrimitive.CommandEmpty {...props} />
}

function CommandGroup({
  ...props
}: React.ComponentProps<typeof CommandPrimitive.CommandGroup>) {
  return <CommandPrimitive.CommandGroup {...props} />
}

function CommandGroupLabel({
  ...props
}: React.ComponentProps<typeof CommandPrimitive.CommandGroupLabel>) {
  return <CommandPrimitive.CommandGroupLabel {...props} />
}

function CommandSeparator({
  ...props
}: React.ComponentProps<typeof CommandPrimitive.CommandSeparator>) {
  return <CommandPrimitive.CommandSeparator {...props} />
}

function CommandItem({
  ...props
}: React.ComponentProps<typeof CommandPrimitive.CommandItem>) {
  return <CommandPrimitive.CommandItem {...props} />
}

function CommandShortcut({
  ...props
}: React.ComponentProps<typeof CommandPrimitive.CommandShortcut>) {
  return <CommandPrimitive.CommandShortcut {...props} />
}

export {
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
}
