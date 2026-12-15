import React, { type ReactNode } from "react";
import { Modal } from "@getpaseo/plugin/client/ui";
import { Colors, Metrics, useSheetColors, useSizes } from "./ui";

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
  // Paseo mounts the native sheet body outside the plugin tree. Capture both
  // contexts here and restore them inside Modal.Content, across the portal.
  const colors = useSheetColors();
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
        <Colors.Provider value={colors}>
          <Metrics.Provider value={sizes}>{children}</Metrics.Provider>
        </Colors.Provider>
      </Modal.Content>
    </Modal>
  );
}
