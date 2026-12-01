import * as Radix from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./button";

export function Dialog({
  title,
  description,
  children,
  onClose,
  side = false,
  trigger,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  onClose: () => void;
  side?: boolean;
  trigger?: HTMLElement | null;
}) {
  return (
    <Radix.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Radix.Portal>
        <div className="dialog-overlay" data-state="open" aria-hidden="true" />
        <Radix.Content
          className={`dialog ${side ? "dialog-side" : ""}`}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (event.target instanceof Node && event.target.isConnected)
              return;
            (trigger?.isConnected
              ? trigger
              : document.querySelector<HTMLElement>("#main-content")
            )?.focus({ preventScroll: true });
          }}
        >
          <div className="dialog-heading">
            <div>
              <Radix.Title>{title}</Radix.Title>
              <Radix.Description className={description ? "muted" : "sr-only"}>
                {description ?? "Janela de diálogo"}
              </Radix.Description>
            </div>
            <Radix.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Fechar">
                <X size={19} />
              </Button>
            </Radix.Close>
          </div>
          {children}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
