import React, { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Platform,
  View,
  type PointerEvent,
  type ViewStyle,
} from "react-native";
import { Icon, tooltip } from "./icons";
import { useColors, useSizes, keyboardFocus } from "./ui";
import { ProjectMark } from "./project-icon";
import { MachineTile } from "./machine-tile";
import type { Machine } from "./hosts";
import type { NodeRow } from "./model";
import { levels } from "./model";
import { insertionSlot, type DragGroup, type Header } from "./project-order";

type Drag = {
  source: string;
  group: DragGroup;
  start: number;
  startX: number;
  y: number;
  x: number;
  bounds?: { left: number; top: number; width: number; height: number };
  centers: Map<number, Header>;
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

// What a drag needs of the list it scrolls.
type Scroller = {
  scrollToOffset(target: { offset: number; animated: boolean }): void;
};

// On web, moves the sheet around rows that have no list of their own. A native
// sheet takes the touch over by itself.
function panSheet(view: View | null, distance: number) {
  type Box = {
    parentElement: Box | null;
    scrollHeight: number;
    clientHeight: number;
    scrollTop: number;
  };
  if (Platform.OS !== "web") return;
  let node = (view as unknown as Box | null)?.parentElement;
  while (node) {
    const before = node.scrollTop;
    if (node.scrollHeight > node.clientHeight) node.scrollTop -= distance;
    if (node.scrollTop !== before) return;
    node = node.parentElement;
  }
}

// One gesture moves a row among its own siblings: a host, a project in its
// zone, a workspace or a session. `groups` maps each draggable row to them.
// Rows in a sheet that scrolls itself leave `list` empty.
export function useRowDrag(
  groups: ReadonlyMap<string, DragGroup>,
  disabled: boolean,
  commit: (group: DragGroup, source: string, slot: number) => void,
) {
  const list = useRef<Scroller>(null);
  const viewport = useRef<View>(null);
  const headers = useRef(new Map<string, { view: View; index: number }>());
  const scroll = useRef(0);
  const height = useRef(0);
  const drag = useRef<Drag | undefined>(undefined);
  const [hint, hintAt] = useState<{
    source: string;
    slot: number;
    group: DragGroup;
  }>();
  // A finger lifts the row by holding it, before any movement.
  const [lifted, lift] = useState<string>();
  // The rows a gesture would move among, if they are still the ones on screen.
  function current(source: string, previous?: DragGroup) {
    const group = groups.get(source);
    if (!group || group.ids.length < 2) return;
    if (
      previous &&
      previous !== group &&
      (previous.id !== group.id ||
        previous.store !== group.store ||
        previous.ids.length !== group.ids.length ||
        previous.ids.some((id, i) => id !== group.ids[i]))
    )
      return;
    return group;
  }
  function cancel() {
    if (drag.current?.frame != null) cancelAnimationFrame(drag.current.frame);
    drag.current = undefined;
    hintAt(undefined);
    lift(undefined);
  }
  // A refresh can hide or reorder a row during a gesture. Never save the
  // old drop index against a different set of rows.
  useEffect(() => {
    const state = drag.current;
    if (disabled || (state && !current(state.source, state.group))) cancel();
  }, [disabled, groups]);
  useEffect(
    () => () => {
      if (drag.current?.frame != null) cancelAnimationFrame(drag.current.frame);
      drag.current = undefined;
    },
    [],
  );

  function measureHeaders(state: Drag) {
    const offset = scroll.current;
    headers.current.forEach(({ view, index }, id) => {
      if (state.group.ids[index] !== id) return;
      measure(view, (left, top, width, rowHeight) => {
        if (rowHeight && width)
          state.centers.set(index, {
            index,
            center: top + rowHeight / 2 + offset,
            ...(state.group.flow && {
              middle: left + width / 2,
              half: rowHeight / 2,
            }),
          });
      });
    });
  }

  function start(source: string, x: number, y: number, held = false) {
    const group = current(source);
    if (disabled || !group || drag.current || !viewport.current) return;
    if (held) lift(source);
    const state: Drag = {
      source,
      group,
      start: y,
      startX: x,
      x,
      y,
      centers: new Map(),
    };
    drag.current = state;
    measure(viewport.current, (left, top, width, height) => {
      state.bounds = { left, top, width, height };
    });
    measureHeaders(state);
  }
  // Rows only move up and down, buttons in a group along their line as well.
  const travelled = (state: Drag) =>
    Math.abs(state.y - state.start) >= 4 ||
    (!!state.group.flow && Math.abs(state.x - state.startX) >= 4);
  function update(state: Drag) {
    if (!state.bounds || (state.slot === undefined && !travelled(state)))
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
      state.centers.values(),
      state.y + scroll.current,
      state.x,
    );
    if (slot !== undefined && slot !== state.slot) {
      state.slot = slot;
      hintAt({ source: state.source, slot, group: state.group });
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
    if (!disabled && state?.slot !== undefined) {
      const group = current(state.source, state.group);
      if (group) commit(group, state.source, state.slot);
    }
    return !!state && (state.slot !== undefined || travelled(state));
  }
  return {
    list,
    viewport,
    hint,
    lifted,
    disabled,
    has: (id: string) => groups.has(id),
    register: (id: string, index: number, view: View | null) => {
      if (view) headers.current.set(id, { view, index });
      else headers.current.delete(id);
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
      if (!list.current) return panSheet(viewport.current, distance);
      const offset = Math.max(0, scroll.current - distance);
      scroll.current = offset;
      list.current.scrollToOffset({ offset, animated: false });
    },
    abandon(source: string) {
      if (drag.current?.source === source) cancel();
    },
    step(source: string, direction: number) {
      const group = current(source);
      if (!disabled && group)
        commit(
          group,
          source,
          group.ids.indexOf(source) + (direction > 0 ? 2 : -1),
        );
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

// How long a finger rests on a handle before the row lifts. Shorter touches
// scroll the list or press the row as usual.
const holdDelay = 320;
const holdSlop = 8;

export type RowDrag = ReturnType<typeof useRowDrag>;

// A mouse drags at once, a finger holds first, and a press without movement
// does what pressing the row would.
export function DragHandle({
  id,
  label,
  hint,
  drag,
  press,
  style,
  button = false,
  selected,
  menu,
  children,
}: {
  id: string;
  label: string;
  hint: string;
  drag: RowDrag;
  // A button passes on its click, which tells a double-click from two.
  press: (event: { nativeEvent?: unknown }) => void;
  style: ViewStyle;
  // The handle is a button in its own right rather than part of a row.
  button?: boolean;
  selected?: boolean;
  // A right click, or a finger that held the handle and let go in place.
  menu?: () => void;
  children: (grip: boolean) => ReactNode;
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
  const wanted = useRef(menu);
  wanted.current = menu;
  // A gesture that was not a press, whose click must do nothing.
  const spent = useRef(false);
  const active = drag.hint?.source === id || drag.lifted === id;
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
        drag.start(id, x, y, true);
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
    const context = (event: WebEvent) => {
      const finger = holding.current || hold.current;
      const open = wanted.current;
      if (finger || open) event.preventDefault();
      if (!finger) open?.();
    };
    // The handle has already acted on the touch. The click a browser sends
    // after it could land on whatever has moved under the finger.
    const settle = (event: WebEvent) => event.preventDefault();
    node.addEventListener("touchmove", block, { passive: false });
    node.addEventListener("touchend", settle, { passive: false });
    node.addEventListener("contextmenu", context);
    return () => {
      node.removeEventListener("touchmove", block);
      node.removeEventListener("touchend", settle);
      node.removeEventListener("contextmenu", context);
    };
  }, []);
  const web = {
    onPointerDown: (event: PointerEvent) => {
      const { pointerType, button, pointerId, pageX, pageY } =
        event.nativeEvent;
      if (drag.disabled && !button) return;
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
        spent.current = true;
        capture();
        drag.start(id, pageX, pageY);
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
      const held = holding.current;
      const swiped = swipe.current !== undefined;
      swipe.current = undefined;
      release();
      if (swiped || nativeEvent.button > 0) return;
      if (drag.finish(nativeEvent.pageX, nativeEvent.pageY) && !waiting) return;
      if (nativeEvent.pointerType === "mouse") {
        if (button) spent.current = false;
        else press({});
      }
      // After the touch itself has ended, while the handle is still there.
      else if (waiting) setTimeout(() => press({}), 0);
      else if (held && menu) setTimeout(menu, 0);
    },
    onClick: (event: { nativeEvent?: unknown }) => {
      const ignored = spent.current;
      spent.current = false;
      if (button && !ignored) press(event);
    },
    onPointerCancel: () => {
      spent.current = false;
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
      // Pressing another row's handle blurs this one. Only the handle that
      // owns the gesture may end it.
      drag.abandon(id);
    },
    onKeyDown: (event: { key: string; preventDefault: () => void }) => {
      if (event.key === "Escape") drag.cancel();
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        press({});
      }
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      drag.step(id, event.key === "ArrowUp" ? -1 : 1);
    },
  };
  return (
    <View
      {...(Platform.OS === "web"
        ? web
        : {
            onStartShouldSetResponder: () => button || !drag.disabled,
            onResponderGrant: (event) =>
              arm(event.nativeEvent.pageX, event.nativeEvent.pageY),
            onResponderMove: ({ nativeEvent }) => {
              if (strayed(nativeEvent.pageX, nativeEvent.pageY)) release();
              else if (!hold.current)
                drag.move(nativeEvent.pageX, nativeEvent.pageY);
            },
            onResponderRelease: ({ nativeEvent }) => {
              const waiting = !!hold.current;
              const held = holding.current;
              release();
              const dragged = drag.finish(nativeEvent.pageX, nativeEvent.pageY);
              if (waiting) press({});
              else if (held && !dragged) menu?.();
            },
            onResponderTerminate: () => {
              release();
              drag.cancel();
            },
            // Until the hold completes, the list may take the touch to scroll.
            onResponderTerminationRequest: () => !holding.current,
          })}
      tabIndex={drag.disabled && !button ? -1 : 0}
      accessible
      accessibilityRole={button ? "button" : "adjustable"}
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityActions={[
        ...(button ? [{ name: "activate" }] : []),
        ...(menu ? [{ name: "longpress", label: "打开菜单" }] : []),
        { name: "increment", label: "下移" },
        { name: "decrement", label: "上移" },
      ]}
      onAccessibilityAction={({ nativeEvent: { actionName } }) => {
        if (actionName === "activate") press({});
        else if (actionName === "longpress") menu?.();
        else drag.step(id, actionName === "increment" ? 1 : -1);
      }}
      ref={(node) => {
        element.current = node;
        tooltip(label)(node);
      }}
      style={{
        ...style,
        borderRadius: sizes.radius,
        borderWidth: 1,
        borderColor: focused ? colors.accentText : "transparent",
        // React Native's style types omit these web-only properties.
        ...(Platform.OS === "web"
          ? ({
              touchAction: "none",
              userSelect: "none",
              WebkitTouchCallout: "none",
              cursor: active ? "grabbing" : button ? "pointer" : "grab",
            } as unknown as ViewStyle)
          : {}),
      }}
    >
      {children(hover || active || focused)}
    </View>
  );
}

// Where the row would land.
export function DropLine({ style }: { style: ViewStyle }) {
  const colors = useColors();
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        zIndex: 1,
        height: 2,
        borderRadius: 1,
        backgroundColor: colors.accent,
        ...style,
      }}
    />
  );
}

// A host's tile doubles as its drag handle, as a project's mark does.
export function HostGrip({
  machine,
  drag,
  press,
}: {
  machine: Machine;
  drag: RowDrag;
  press: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const size = sizes.finger ? 32 : 26;
  return (
    <DragHandle
      id={machine.serverId}
      label={"拖拽排序 " + machine.label}
      hint="拖动或按上下键调整主机顺序，手指需先按住"
      drag={drag}
      press={press}
      style={{
        width: sizes.finger ? sizes.hit : size + 8,
        minHeight: sizes.hit,
        alignSelf: "stretch",
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      {(grip) =>
        grip ? (
          <View
            style={{
              width: size,
              height: size,
              borderRadius: Math.round(size * 0.28),
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.surface2,
            }}
          >
            <Icon name="grip" color={colors.foregroundMuted} />
          </View>
        ) : (
          <MachineTile machine={machine} size={size} strong={false} />
        )
      }
    </DragHandle>
  );
}

// The project's mark doubles as its drag handle.
export function ProjectGrip({
  id,
  project,
  drag,
  press,
}: {
  id: string;
  project: NodeRow;
  drag: RowDrag;
  press: () => void;
}) {
  const sizes = useSizes();
  return (
    <DragHandle
      id={id}
      label={"拖拽排序 " + project.name}
      hint="拖动或按上下键调整项目顺序，手指需先按住"
      drag={drag}
      press={press}
      style={{
        width: sizes.finger ? sizes.hit : sizes.avatar + 8,
        minHeight: sizes.row,
        alignSelf: "stretch",
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      {(grip) => <ProjectMark project={project} grip={grip} />}
    </DragHandle>
  );
}

// The lamp of a session and the icon of a workspace double as their handles.
// The handle lies over it, so the row keeps its layout, and turns into a grip
// under the pointer or keyboard focus. A press without movement opens the row.
export function RowGrip({
  id,
  node,
  drag,
  press,
}: {
  id: string;
  node: NodeRow;
  drag: RowDrag;
  press: () => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const lineHeight = Math.ceil(sizes.title * 1.45);
  // The lamp sits after the row's 1-point border and 6-point inset. Under a
  // finger the handle reaches into the indent on its left and stops before
  // the title, where a long press still opens the session's details.
  const lampEnd = 7 + sizes.symbol;
  const place: ViewStyle = sizes.finger
    ? {
        left: lampEnd + 3 - sizes.hit,
        width: sizes.hit,
        alignItems: "flex-end",
        justifyContent: "center",
      }
    : {
        left: 0,
        width: lampEnd + 7,
        alignItems: "center",
        justifyContent: "flex-start",
        paddingTop: 1 + Math.max(3, (sizes.row - 2 - lineHeight) / 2),
      };
  return (
    <DragHandle
      id={id}
      label={"拖拽排序 " + node.name}
      hint={"拖动或按上下键调整" + levels[node.level] + "顺序，手指需先按住"}
      drag={drag}
      press={press}
      style={{ position: "absolute", top: 0, bottom: 0, ...place }}
    >
      {(grip) =>
        grip && (
          <View
            style={{
              width: sizes.symbol + 8,
              height: lineHeight,
              borderRadius: 5,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.surface2,
            }}
          >
            <Icon name="grip" color={colors.foregroundMuted} />
          </View>
        )
      }
    </DragHandle>
  );
}
