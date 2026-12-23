import React, { useEffect, useRef, useState } from "react";
import { Platform, View } from "react-native";
import { useToast } from "@getpaseo/plugin/client/ui";
import { cleanTitle, titleLimit } from "./rename";
import { Input, useColors, useSizes } from "./ui";

// Tells a double-click from two clicks. The system times it and counts it on
// the event; keys report no count. The first click acts at once, and what it
// opens can move the list, so the second one may land on a neighbour. The row
// that took the first click is the one to rename. A finger renames from the
// row's menu instead, because its first tap already leaves the sidebar.
let first: { rename: () => void; at: number } | undefined;
export function press(
  // A key press on the web arrives as the bare DOM event.
  event: { nativeEvent?: unknown },
  action: () => void,
  rename?: () => void,
) {
  const aimed = first;
  first = undefined;
  const { detail } = (event.nativeEvent ?? {}) as { detail?: number };
  if (
    Platform.OS === "web" &&
    detail === 2 &&
    aimed &&
    Date.now() - aimed.at < 1000
  )
    return aimed.rename();
  if (rename) first = { rename, at: Date.now() };
  action();
}

// The first click of a double-click has already folded or unfolded the row.
// Starting to rename puts the row back the way it was.
export function useInlineRename(
  folded: boolean,
  saving: boolean,
  toggle: () => void,
) {
  const [editing, edit] = useState(false);
  const [wanted, want] = useState<boolean>();
  const before = useRef<boolean>(undefined);
  useEffect(() => {
    if (wanted === undefined || saving) return;
    want(undefined);
    if (folded !== wanted) toggle();
  }, [wanted, saving, folded]);
  return {
    editing,
    // Called with each first click that folds.
    remember: () => {
      before.current = folded;
    },
    start() {
      want(before.current);
      before.current = undefined;
      edit(true);
    },
    stop: () => edit(false),
  };
}

// The title turned into a field, in the same place and type size. Enter or
// leaving the field saves, Escape keeps the old name.
export function InlineTitle({
  label,
  value,
  size,
  limit = titleLimit,
  save,
  close,
}: {
  label: string;
  value: string;
  size: number;
  limit?: number;
  save: (next: string) => Promise<unknown>;
  close: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const toast = useToast();
  const [text, set] = useState(value);
  const [busy, setBusy] = useState(false);
  const [round, again] = useState(0);
  const opened = useRef(Date.now());
  const ended = useRef(false);
  function end() {
    if (ended.current) return;
    ended.current = true;
    close();
  }
  async function commit() {
    if (busy || ended.current) return;
    const next = cleanTitle(text, limit);
    if (!next || next === cleanTitle(value, limit)) return end();
    setBusy(true);
    try {
      await save(next);
      end();
    } catch (reason) {
      toast.show(
        "重命名失败" + (reason instanceof Error ? " · " + reason.message : ""),
        { variant: "error" },
      );
      setBusy(false);
      again((count) => count + 1);
    }
  }
  const height = Math.ceil(size * 1.45) + 6;
  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        // The frame grows outwards, so the text and the row stay put.
        marginVertical: -3,
        marginLeft: -6,
        paddingHorizontal: 5,
        height,
        justifyContent: "center",
        flexDirection: "row",
        alignItems: "center",
        borderRadius: sizes.radius,
        borderWidth: 1,
        borderColor: colors.accentText,
        backgroundColor: colors.surface0,
        opacity: busy ? 0.6 : 1,
      }}
    >
      <Input
        key={round}
        bare
        focus
        selectAll
        label={label}
        placeholder={value}
        value={text}
        set={set}
        size={size}
        height={height - 2}
        maxLength={Math.max(limit, value.length)}
        disabled={busy}
        submit={() => void commit()}
        escape={end}
        leave={() => {
          // Opening a session on the first click moves the focus to its
          // composer a moment later. Take it back once the page settles.
          if (Date.now() - opened.current < 800 && text === value)
            setTimeout(() => again((count) => count + 1), 60);
          else void commit();
        }}
      />
    </View>
  );
}
