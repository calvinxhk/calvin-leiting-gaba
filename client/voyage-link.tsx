import React, { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { openExternalUrl } from "@getpaseo/plugin/client";
import { Icon } from "./icons";
import { keyboardFocus, row, T, useInk, useSizes } from "./ui";

// Leave private titles and names in GitHub. The link contains the same
// account, range and filters the server used to produce the aggregate.
export function GitHubLink({
  url,
  label,
  children,
  fill = false,
  onOpen,
}: {
  url: string;
  label: string;
  children: ReactNode;
  fill?: boolean;
  onOpen?: () => void;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const [hover, highlight] = useState(false);
  const [focus, outline] = useState(false);
  const [failed, fail] = useState(false);
  return (
    <View style={{ minWidth: 0, maxWidth: "100%", flex: fill ? 1 : undefined }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onFocus={() => outline(keyboardFocus())}
        onBlur={() => outline(false)}
        onHoverIn={() => highlight(true)}
        onHoverOut={() => highlight(false)}
        onPress={() => {
          onOpen?.();
          fail(false);
          void openExternalUrl(url).catch(() => fail(true));
        }}
        style={({ pressed }) => ({
          ...row,
          gap: 4,
          minWidth: sizes.hit,
          minHeight: sizes.hit,
          paddingHorizontal: 4,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: focus ? ink.trace : "transparent",
          backgroundColor: pressed || hover ? ink.hover : undefined,
          cursor: "pointer",
          justifyContent: "center",
        })}
      >
        {children}
        <Icon name="open" color={ink.trace} />
      </Pressable>
      {failed && (
        <T size={sizes.secondary} lines={2} color={ink.fuel.warning}>
          无法打开 GitHub，请重试
        </T>
      )}
    </View>
  );
}
