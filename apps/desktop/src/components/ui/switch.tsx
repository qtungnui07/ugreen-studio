import * as React from "react";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { cn } from "@/lib/utils";

/** shadcn/ui-style switch adapted to the UGREEN Studio palette. */
export const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitive.Root
    ref={ref}
    className={cn(
      "focus-ring peer inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150",
      "data-[state=checked]:border-accent/50 data-[state=checked]:bg-accent/80",
      "data-[state=unchecked]:border-line-strong data-[state=unchecked]:bg-panel-3",
      "disabled:cursor-not-allowed disabled:opacity-45",
      className,
    )}
    {...props}
  >
    <SwitchPrimitive.Thumb
      className={cn(
        "pointer-events-none block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-150",
        "translate-x-1 data-[state=checked]:translate-x-6 data-[state=checked]:bg-accent-ink",
      )}
    />
  </SwitchPrimitive.Root>
));
Switch.displayName = "Switch";
