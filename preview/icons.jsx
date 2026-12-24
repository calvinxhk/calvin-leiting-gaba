// Preview only. The installed plugin uses the renderer supplied by Paseo.
import React from "react";
import {
  GitCommitHorizontal,
  GitPullRequest,
  GitMerge,
  CircleCheck,
  Rocket,
  Bell,
  BellOff,
  Volume2,
  VolumeX,
  Play,
  Pause,
  AppWindow,
  Archive,
  Clock3,
  GitBranch,
  Hash,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  ChartColumn,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Eye,
  EyeOff,
  Folder,
  LayoutGrid,
  MessageSquare,
  Minus,
  Monitor,
  Laptop,
  HardDrive,
  Server,
  Plus,
  Pencil,
  Settings,
  Pin,
  Check,
  GripVertical,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Square,
  SquareCheck,
  SquareMinus,
  Undo2,
  UserRound,
  X,
  Radar,
  Gauge,
  Coins,
  CircleDot,
  Hexagon,
  Orbit,
  Trash2,
  TriangleAlert,
  CheckCheck,
  Film,
  Music,
  Bot,
  Sparkles,
} from "lucide-react";

const glyphs = {
  GitCommitHorizontal,
  GitPullRequest,
  GitMerge,
  CircleCheck,
  Rocket,
  Bell,
  BellOff,
  Volume2,
  VolumeX,
  Play,
  Pause,
  AppWindow,
  Archive,
  Clock3,
  GitBranch,
  Hash,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  ChartColumn,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Eye,
  EyeOff,
  Folder,
  LayoutGrid,
  MessageSquare,
  Minus,
  Monitor,
  Laptop,
  HardDrive,
  Server,
  Plus,
  Pencil,
  Settings,
  Pin,
  Check,
  GripVertical,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Square,
  SquareCheck,
  SquareMinus,
  Undo2,
  UserRound,
  X,
  Radar,
  Gauge,
  Coins,
  CircleDot,
  Hexagon,
  Orbit,
  Trash2,
  TriangleAlert,
  CheckCheck,
  Film,
  Music,
};
export function Icon({ name, icon, size, color }) {
  // Fail dashboard charts only, leaving small sidebar gauges intact. Clear
  // the hash without reloading to simulate a working renderer on retry.
  if (icon?.svg && size >= 64 && globalThis.location?.hash === "#no-charts")
    throw new Error("模拟图形渲染失败");
  if (icon?.svg)
    return (
      <span
        aria-hidden
        style={{ display: "flex", width: size, height: size, color }}
        dangerouslySetInnerHTML={{
          __html: icon.svg.replace(
            "<svg ",
            `<svg width="${size}" height="${size}" `,
          ),
        }}
      />
    );
  const Glyph = glyphs[name];
  return <Glyph aria-hidden size={size} color={color} />;
}

// Stand-ins for the host's provider mark and toast.
export function ProviderIcon({ provider, size, color }) {
  const Glyph = /claude/i.test(provider) ? Sparkles : Bot;
  return <Glyph aria-hidden size={size} color={color} />;
}
export function useToast() {
  const show = (message, { durationMs = 2200 } = {}) => {
    document.getElementById("sample-toast")?.remove();
    const note = document.createElement("div");
    note.id = "sample-toast";
    note.textContent = message;
    note.setAttribute("role", "status");
    note.style.cssText =
      "pointer-events:none;position:fixed;left:50%;bottom:24px;transform:translateX(-50%);width:max-content;max-width:85vw;padding:8px 14px;border-radius:8px;background:#1f2937;color:#fff;font:13px system-ui;z-index:9";
    document.body.append(note);
    setTimeout(() => note.remove(), durationMs);
  };
  return { show, error: show };
}

// Stand-in for the row Paseo draws in its sidebar header and footer.
export function SidebarRow({ icon, label, onPress, active, trailing }) {
  const Glyph = typeof icon === "function" ? icon : glyphs[icon];
  return (
    <div
      className={"native-row" + (active ? " active" : "")}
      style={{ display: "flex", alignItems: "center" }}
    >
      <button
        aria-label={label}
        onClick={onPress}
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          gap: 8,
          textAlign: "left",
          background: active ? "#8196b52b" : "none",
          padding: "7px 10px",
          fontSize: "var(--native-label, 13px)",
          minHeight: "var(--native-hit, 30px)",
        }}
      >
        {Glyph && <Glyph size={15} color="currentColor" />}
        {label}
      </button>
      {/* Paseo wraps the trailing slot in a separate, auto-sized target. */}
      {trailing && (
        <div style={{ display: "flex", alignItems: "center", paddingRight: 8 }}>
          {trailing}
        </div>
      )}
    </div>
  );
}
export const SidebarSeparator = () => <hr />;

// Stand-in for the pill Paseo draws above a session's composer.
export function ComposerPill({ icon, label, title, onPress }) {
  const Glyph = typeof icon === "function" ? icon : glyphs[icon];
  return (
    <button
      className="pill"
      aria-label={title || label}
      title={title || label}
      onClick={onPress}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        borderRadius: 999,
        padding: "4px 10px",
        fontSize: "var(--native-label, 12px)",
        minHeight: "var(--native-hit, 26px)",
      }}
    >
      {Glyph && <Glyph size={13} color="currentColor" />}
      {label}
    </button>
  );
}

// Native Paseo hosts the sheet outside the plugin's providers. An inline
// dialog or React DOM portal would incorrectly inherit the plugin contexts.
const SheetHost = React.createContext(null);

export function PreviewRoot({ style, children }) {
  const [sheet, present] = React.useState(null);
  return (
    <div style={style}>
      <SheetHost.Provider value={present}>{children}</SheetHost.Provider>
      {sheet}
    </div>
  );
}

export function Modal(props) {
  const present = React.useContext(SheetHost);
  React.useLayoutEffect(() => {
    if (!present) return;
    present(<Dialog {...props} />);
    return () => present(null);
  }, [present, props]);
  return present ? null : <Dialog {...props} />;
}

function Dialog({ title, open, onOpenChange, children }) {
  const ref = React.useRef(null);
  React.useLayoutEffect(() => {
    const dialog = ref.current;
    if (open) dialog.showModal();
    return () => dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onOpenChange(false);
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onOpenChange(false);
      }}
      style={{
        position: "fixed",
        margin: "auto auto 0",
        width: "min(100%,520px)",
        maxWidth: "100%",
        maxHeight: "84dvh",
        border: 0,
        padding: 0,
        borderRadius: "20px 20px 0 0",
        color: "inherit",
        background: "var(--surface)",
      }}
    >
      <div
        style={{
          position: "sticky",
          top: 0,
          zIndex: 1,
          background: "var(--surface)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "10px 16px 0",
          fontSize: 17,
        }}
      >
        <strong>{title}</strong>
        <button
          aria-label={"关闭" + title}
          style={{ width: 44, height: 44, borderRadius: 22 }}
          onClick={() => onOpenChange(false)}
        >
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
Modal.Content = function Content({
  contentContainerStyle,
  scrollable = true,
  children,
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        boxSizing: "border-box",
        height: scrollable ? undefined : "calc(84dvh - 54px)",
        ...contentContainerStyle,
      }}
    >
      {children}
    </div>
  );
};
export { FlatList, ScrollView, TextInput } from "react-native";
// Paseo's Markdown renderer; the sample shows the source text as is.
export const Markdown = ({ children }) => (
  <div style={{ whiteSpace: "pre-wrap" }}>{children}</div>
);

// The phone app plays media in this frame. The web sample never mounts it.
export function HtmlFrame() {
  return null;
}
