// Preview only. The installed plugin uses the renderer supplied by Paseo.
import React from "react";
import {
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
  ChevronRight,
  Ellipsis,
  Eye,
  EyeOff,
  Folder,
  LayoutGrid,
  MessageSquare,
  Minus,
  Monitor,
  Plus,
  Pencil,
  Pin,
  Check,
  GripVertical,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Square,
  SquareCheck,
  UserRound,
  X,
  Radar,
  TriangleAlert,
  CheckCheck,
  Bot,
  Sparkles,
} from "lucide-react";

const glyphs = {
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
  ChevronRight,
  Ellipsis,
  Eye,
  EyeOff,
  Folder,
  LayoutGrid,
  MessageSquare,
  Minus,
  Monitor,
  Plus,
  Pencil,
  Pin,
  Check,
  GripVertical,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Square,
  SquareCheck,
  UserRound,
  X,
  Radar,
  TriangleAlert,
  CheckCheck,
};
export function Icon({ name, icon, size, color }) {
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
  const show = (message) => {
    const note = document.createElement("div");
    note.textContent = message;
    note.setAttribute("role", "status");
    note.style.cssText =
      "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);padding:8px 14px;border-radius:8px;background:#1f2937;color:#fff;font:13px system-ui;z-index:9";
    document.body.append(note);
    setTimeout(() => note.remove(), 2200);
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
          fontSize: 13,
        }}
      >
        {Glyph && <Glyph size={15} color="currentColor" />}
        {label}
      </button>
      {trailing}
    </div>
  );
}
export const SidebarSeparator = () => <hr />;
