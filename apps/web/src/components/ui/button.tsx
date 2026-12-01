import { Slot } from "@radix-ui/react-slot";
import type { ComponentProps } from "react";

type ButtonProps = ComponentProps<"button"> & {
  asChild?: boolean;
  variant?: "primary" | "outline" | "ghost" | "danger";
  size?: "regular" | "icon" | "small";
};

// shadcn/ui's Slot composition keeps a single interactive element for link buttons.
export function Button({
  asChild,
  variant = "primary",
  size = "regular",
  className = "",
  type = "button",
  ...props
}: ButtonProps) {
  const Component = asChild ? Slot : "button";
  return (
    <Component
      {...(asChild ? {} : { type })}
      className={`button button-${variant} button-${size} ${className}`}
      {...props}
    />
  );
}
