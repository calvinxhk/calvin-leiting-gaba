import React, { useEffect, useRef, useState } from "react";
import {
  FlatList,
  Platform,
  View,
  type PointerEvent,
  type ViewStyle,
} from "react-native";
import { tooltip } from "./icons";
import { useColors, useSizes, keyboardFocus } from "./ui";
import { ProjectMark } from "./entry";
import type { SidebarLine } from "./sidebar";
import type { NodeRow } from "./model";
import { insertionSlot } from "./project-order";

type Drag = {
  source: string;
  keys: string[];
  start: number;
  y: number;
  x: number;
  bounds?: { left: number; top: number; width: number; height: number };
  centers: Map<string, number>;
  slot?: number;
  frame?: number;
  edge?: { speed: number; since: number };
};

function measure(
  node: View,
  callback: (left: number, top: number, width: number, height: number) => void,
) {
  if (
    "getBoundingClientRect" in node &&
    typeof node.getBoundingClientRect === "function"
  ) {
    const { left, top, width, height } = node.getBoundingClientRect();
    callback(left, top, width, height);
  } else {
    node.measureInWindow(callback);
  }
}

export function useProjectDrag(
  projects: NodeRow[],
  disabled: boolean,
  commit: (source: string, slot: number) => void,
) {
  const list = useRef<FlatList<SidebarLine>>(null);
  const viewport = useRef<View>(null);
  const headers = useRef(new Map<string, View>());
  const scroll = useRef(0);
  const height = useRef(0);
  const drag = useRef<Drag | undefined>(undefined);
  const [hint, hintAt] = useState<{ source: string; slot: number }>();
  // A finger lifts the row by holding it, before any movement.
  const [lifted, lift] = useState<string>();
  const keys = projects.map((project) => project.key);
  const order = JSON.stringify(keys);
  function cancel() {
    if (drag.current?.frame != null) cancelAnimationFrame(drag.current.frame);
    drag.current = undefined;
    hintAt(undefined);
    lift(undefined);
  }
  // A refresh can hide or reorder a project during a gesture. Never save
  // the old drop index against a different set of rows.
  useEffect(() => {
    if (
      disabled ||
      (drag.current && JSON.stringify(drag.current.keys) !== order)
    )
      cancel();
  }, [disabled, order]);
  useEffect(
    () => () => {
      if (drag.current?.frame != null) cancelAnimationFrame(drag.current.frame);
      drag.current = undefined;
    },
    [],
  );

  function measureHeaders(state: Drag) {
    const offset = scroll.current;
    headers.current.forEach((node, key) => {
      measure(node, (_, top, width, rowHeight) => {
        if (rowHeight && width)
          state.centers.set(key, top + rowHeight / 2 + offset);
      });
    });
  }

  function start(source: string, x: number, y: number, held = false) {
    if (disabled || drag.current || !viewport.current) return;
    if (held) lift(source);
    const state: Drag = { source, start: y, x, y, keys, centers: new Map() };
    drag.current = state;
    measure(viewport.current, (left, top, width, height) => {
      state.bounds = { left, top, width, height };
    });
    measureHeaders(state);
  }
  function update(state: Drag) {
    if (
      !state.bounds ||
      (state.slot === undefined && Math.abs(state.y - state.start) < 4)
    )
      return;
    const { left, top, width, height: size } = state.bounds;
    const y = state.y - top;
    if (
      state.x < left - 12 ||
      state.x > left + width + 12 ||
      y < -32 ||
      y > size + 32
    ) {
      state.slot = undefined;
      state.edge = undefined;
      hintAt(undefined);
      return;
    }
    const slot = insertionSlot(
      state.keys.flatMap((key, index) => {
        const center = state.centers.get(key);
        return center === undefined ? [] : [{ index, center }];
      }),
      state.y + scroll.current,
    );
    if (slot !== undefined && slot !== state.slot) {
      state.slot = slot;
      hintAt({ source: state.source, slot });
    }
    const speed = y < 32 ? -7 : y > size - 32 ? 7 : 0;
    if (!speed) {
      state.edge = undefined;
      return;
    }
    // Let a quick drop land on the last visible row before scrolling it away.
    if (state.edge?.speed !== speed) state.edge = { speed, since: Date.now() };
    if (state.frame == null) {
      state.frame = requestAnimationFrame(() => {
        state.frame = undefined;
        if (drag.current !== state || !state.edge) return;
        if (Date.now() - state.edge.since < 230) {
          update(state);
          return;
        }
        const offset = Math.max(
          0,
          Math.min(scroll.current + state.edge.speed, height.current - size),
        );
        if (offset !== scroll.current) {
          list.current?.scrollToOffset({ offset, animated: false });
          update(state);
        }
      });
    }
  }
  function move(x: number, y: number) {
    if (!drag.current) return;
    drag.current.y = y;
    drag.current.x = x;
    update(drag.current);
  }
  // Returns whether the pointer travelled, so a still press can act as a tap.
  function finish(x: number, y: number) {
    move(x, y);
    const state = drag.current;
    cancel();
    if (
      !disabled &&
      state?.slot !== undefined &&
      JSON.stringify(state.keys) === order
    )
      commit(state.source, state.slot);
    return (
      !!state && (state.slot !== undefined || Math.abs(y - state.start) >= 4)
    );
  }
  return {
    list,
    viewport,
    hint,
    lifted,
    disabled,
    register: (key: string, view: View | null) => {
      if (view) headers.current.set(key, view);
      else headers.current.delete(key);
    },
    contentHeight: (value: number) => {
      height.current = value;
    },
    onScroll: (offset: number) => {
      scroll.current = offset;
      if (drag.current) measureHeaders(drag.current);
    },
    start,
    move,
    finish,
    cancel,
    // The mark does not hand its touch to the browser, so a swipe that starts
    // on it moves the list from here instead.
    pan(distance: number) {
      const offset = Math.max(0, scroll.current - distance);
      scroll.current = offset;
      list.current?.scrollToOffset({ offset, animated: false });
    },
    abandon(source: string) {
      if (drag.current?.source === source) cancel();
    },
    step(source: string, direction: number) {
      if (!disabled)
        commit(source, keys.indexOf(source) + (direction > 0 ? 2 : -1));
    },
  };
}

// The project has no DOM typings; these are the two members used on web.
type WebEvent = { preventDefault(): void };
type WebNode = {
  addEventListener(
    type: string,
    listener: (event: WebEvent) => void,
    options?: { passive: boolean },
  ): void;
  removeEventListener(type: string, listener: (event: WebEvent) => void): void;
};

// How long a finger rests on the mark before the project lifts. Shorter
// touches scroll the list or toggle the project as usual.
const holdDelay = 320;
const holdSlop = 8;

// The project's mark doubles as its drag handle. A mouse drags at once, a
// finger holds first, and a press without movement toggles the project.
export function ProjectGrip({
  project,
  drag,
  press,
}: {
  project: NodeRow;
  drag: ReturnType<typeof useProjectDrag>;
  press: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const [hover, over] = useState(false);
  const [focused, focus] = useState(false);
  const hold = useRef<{
    timer: ReturnType<typeof setTimeout>;
    x: number;
    y: number;
  }>(undefined);
  const holding = useRef(false);
  const swipe = useRef<number>(undefined);
  const element = useRef<View | null>(null);
  const active =
    drag.hint?.source === project.key || drag.lifted === project.key;
  const label = "拖拽排序 " + project.name;
  function release() {
    if (hold.current) clearTimeout(hold.current.timer);
    hold.current = undefined;
    holding.current = false;
  }
  function arm(x: number, y: number, capture?: () => void) {
    release();
    hold.current = {
      x,
      y,
      timer: setTimeout(() => {
        hold.current = undefined;
        holding.current = true;
        capture?.();
        drag.start(project.key, x, y, true);
      }, holdDelay),
    };
  }
  function strayed(x: number, y: number) {
    const armed = hold.current;
    return !!armed && Math.hypot(x - armed.x, y - armed.y) > holdSlop;
  }
  useEffect(() => release, []);
  // A held finger must not open the browser's context menu or start a page
  // scroll on engines that ignore touch-action for an ongoing touch.
  useEffect(() => {
    const node = element.current as unknown as WebNode | null;
    if (Platform.OS !== "web" || !node?.addEventListener) return;
    const block = (event: WebEvent) => {
      if (holding.current) event.preventDefault();
    };
    const menu = (event: WebEvent) => {
      if (holding.current || hold.current) event.preventDefault();
    };
    node.addEventListener("touchmove", block, { passive: false });
    node.addEventListener("contextmenu", menu);
    return () => {
      node.removeEventListener("touchmove", block);
      node.removeEventListener("contextmenu", menu);
    };
  }, []);
  const web = {
    onPointerDown: (event: PointerEvent) => {
      const { pointerType, button, pointerId, pageX, pageY } =
        event.nativeEvent;
      if (drag.disabled) return;
      const node = event.currentTarget;
      const capture = () => {
        try {
          if (
            "setPointerCapture" in node &&
            typeof node.setPointerCapture === "function"
          )
            node.setPointerCapture(pointerId);
        } catch {
          // The pointer already left; the gesture ends on its own.
        }
      };
      if (pointerType === "mouse") {
        if (button !== 0) return;
        capture();
        drag.start(project.key, pageX, pageY);
      } else {
        // Capture now, so the swipe and the later drag both keep arriving
        // after the finger leaves the mark.
        capture();
        swipe.current = undefined;
        arm(pageX, pageY);
      }
    },
    onPointerMove: ({ nativeEvent }: PointerEvent) => {
      const { pageX, pageY } = nativeEvent;
      if (strayed(pageX, pageY)) {
        release();
        swipe.current = pageY;
      } else if (swipe.current !== undefined) {
        drag.pan(pageY - swipe.current);
        swipe.current = pageY;
      } else if (!hold.current) drag.move(pageX, pageY);
    },
    onPointerUp: ({ nativeEvent }: PointerEvent) => {
      const waiting = !!hold.current;
      const swiped = swipe.current !== undefined;
      swipe.current = undefined;
      release();
      if (swiped) return;
      if (!drag.finish(nativeEvent.pageX, nativeEvent.pageY) || waiting)
        if (nativeEvent.pointerType === "mouse" || waiting) press();
    },
    onPointerCancel: () => {
      swipe.current = undefined;
      release();
      drag.cancel();
    },
    onPointerEnter: ({ nativeEvent }: PointerEvent) =>
      over(nativeEvent.pointerType === "mouse"),
    onPointerLeave: () => over(false),
    onFocus: () => focus(keyboardFocus()),
    onBlur: () => {
      focus(false);
      release();
      // Pressing another project's mark blurs this one. Only the mark that
      // owns the gesture may end it.
      drag.abandon(project.key);
    },
    onKeyDown: (event: { key: string; preventDefault: () => void }) => {
      if (event.key === "Escape") drag.cancel();
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        press();
      }
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      drag.step(project.key, event.key === "ArrowUp" ? -1 : 1);
    },
  };
  return (
    <View
      {...(Platform.OS === "web"
        ? web
        : {
            onStartShouldSetResponder: () => !drag.disabled,
            onResponderGrant: (event) =>
              arm(event.nativeEvent.pageX, event.nativeEvent.pageY),
            onResponderMove: ({ nativeEvent }) => {
              if (strayed(nativeEvent.pageX, nativeEvent.pageY)) release();
              else if (!hold.current)
                drag.move(nativeEvent.pageX, nativeEvent.pageY);
            },
            onResponderRelease: ({ nativeEvent }) => {
              const waiting = !!hold.current;
              release();
              drag.finish(nativeEvent.pageX, nativeEvent.pageY);
              if (waiting) press();
            },
            onResponderTerminate: () => {
              release();
              drag.cancel();
            },
            // Until the hold completes, the list may take the touch to scroll.
            onResponderTerminationRequest: () => !holding.current,
          })}
      tabIndex={drag.disabled ? -1 : 0}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityHint="拖动或按上下键调整项目顺序，手指需先按住"
      accessibilityActions={[
        { name: "increment", label: "下移" },
        { name: "decrement", label: "上移" },
      ]}
      onAccessibilityAction={(event) =>
        drag.step(
          project.key,
          event.nativeEvent.actionName === "increment" ? 1 : -1,
        )
      }
      ref={(node) => {
        element.current = node;
        tooltip(label + " · 也可按上下键")(node);
      }}
      style={{
        width: sizes.finger ? sizes.hit : sizes.avatar + 8,
        minHeight: sizes.row,
        alignSelf: "stretch",
        justifyContent: "center",
        alignItems: "center",
        borderRadius: sizes.radius,
        borderWidth: 1,
        borderColor: focused ? colors.accentText : "transparent",
        // React Native's style types omit these web-only properties.
        ...(Platform.OS === "web"
          ? ({
              touchAction: "none",
              userSelect: "none",
              WebkitTouchCallout: "none",
              cursor: active ? "grabbing" : "grab",
            } as unknown as ViewStyle)
          : {}),
      }}
    >
      <ProjectMark project={project} grip={hover || active || focused} />
    </View>
  );
}
