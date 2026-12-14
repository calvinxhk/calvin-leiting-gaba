import React, { type ReactNode } from "react";
import { Modal } from "@getpaseo/plugin/client/ui";
import { useSizes } from "./ui";

// Keep desktop panels inline. Paseo owns the sheet gestures, safe area and
// keyboard clearance on a phone. Only mount an open sheet, never one per row.
export function TouchSheet({
  title,
  close,
  scrollable = true,
  children,
}: {
  title: string;
  close: () => void;
  scrollable?: boolean;
  children: ReactNode;
}) {
  const sizes = useSizes();
  if (!sizes.finger) return <>{children}</>;
  return (
    <Modal
      title={title}
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Modal.Content
        scrollable={scrollable}
        contentContainerStyle={{ padding: 16, gap: 8 }}
      >
        {children}
      </Modal.Content>
    </Modal>
  );
}
