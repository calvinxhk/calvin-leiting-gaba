import React, { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { type Lead, type Pulse, type Severity } from "./foresight";
import { Icon } from "./icons";
import { signals } from "./signals";
import { Button, T, keyboardFocus, row, wrap, useInk, useSizes } from "./ui";

export function Card({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  const ink = useInk();
  return (
    <View
      role="region"
      aria-label={label}
      style={{
        gap: 10,
        padding: 14,
        backgroundColor: ink.background,
        borderWidth: 1,
        borderColor: ink.edge,
        borderRadius: 16,
      }}
    >
      {children}
    </View>
  );
}

export function Heading({
  name,
  children,
}: {
  name: string;
  children?: ReactNode;
}) {
  const ink = useInk();
  return (
    <View style={{ ...wrap, gap: 6 }}>
      <View style={{ flexGrow: 1, flexShrink: 1, minWidth: 80 }}>
        <T bold size={17} lines={2} color={ink.paper}>
          {name}
        </T>
      </View>
      {children}
    </View>
  );
}

// Keep the other cards usable when a child fails to render. Retrying mounts
// just this card again, using the latest host data.
export class CardBoundary extends React.Component<
  { name: string; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    const { name, children } = this.props;
    if (!this.state.failed) return children;
    return (
      <Card label={name}>
        <Heading name={name} />
        <View style={row}>
          <Button
            small
            label={"重试 · " + name}
            on={() => this.setState({ failed: false })}
          />
        </View>
      </Card>
    );
  }
}

export function useSeverity() {
  const ink = useInk();
  return (severity: Severity) =>
    severity === "danger"
      ? ink.fuel.danger
      : severity === "warning"
        ? ink.fuel.warning
        : ink.trace;
}

const shown = 5;

// Each kind of trouble gets one line (quota gets one per plan), with the one
// session or reading that best explains it. The sidebar remains the place to
// see every session.
export function LeadList({
  leads,
  open,
  fuel,
}: {
  leads: Lead[];
  open: (lead: Lead) => void;
  fuel?: (account?: string) => void;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const tint = useSeverity();
  const [all, expand] = useState(false);
  // Informational items stay available without displacing project work on
  // short screens. The feed is sorted by severity before it reaches here.
  const first = Math.min(
    shown,
    leads.filter((lead) => lead.severity !== "info").length,
  );
  const visible = all ? leads : leads.slice(0, first);
  return (
    <Card label="先机">
      <Heading name="先机">
        {leads.length ? (
          <View style={{ ...wrap, gap: 10 }}>
            {(["danger", "warning", "info"] as const).map((level, index) => {
              const count = leads.filter(
                (lead) => lead.severity === level,
              ).length;
              return count ? (
                <T key={level} tabular size={sizes.control} color={tint(level)}>
                  {["紧急", "预警", "动态"][index]} {count}
                </T>
              ) : null;
            })}
          </View>
        ) : (
          <View style={{ ...row, gap: 4 }}>
            <Icon name="resolved" color={ink.fuel.ok} />
            <T size={sizes.control} color={ink.soft}>
              一切正常
            </T>
          </View>
        )}
      </Heading>
      {visible.map((lead) => {
        const color = tint(lead.severity);
        const action = lead.target
          ? "打开会话"
          : lead.fuel && fuel
            ? "看燃料舱"
            : "";
        const icon = !!action && (
          <Icon
            name={lead.target ? "open" : "gauge"}
            color={ink.trace}
            role="symbol"
          />
        );
        return (
          <View
            key={lead.key}
            role="group"
            aria-label={[
              lead.kind,
              lead.title,
              lead.detail,
              lead.alternate && "可用 · " + lead.alternate,
            ]
              .filter(Boolean)
              .join(" · ")}
          >
            <TowerLine
              accent={color}
              label={action ? action + " · " + lead.title : lead.title}
              on={
                action
                  ? () => (lead.target ? open(lead) : fuel?.(lead.fuel))
                  : undefined
              }
            >
              <View style={{ ...row, gap: 10 }}>
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                  <View style={{ ...row, gap: 8, alignItems: "flex-start" }}>
                    <View style={{ paddingTop: 2 }}>
                      <T bold size={sizes.secondary} color={color}>
                        {lead.kind}
                      </T>
                    </View>
                    <T flex bold lines={2} color={ink.paper}>
                      {lead.title}
                    </T>
                    {sizes.finger && icon}
                  </View>
                  {!!lead.detail && (
                    <T lines={3} size={sizes.control} color={ink.soft}>
                      {lead.detail}
                    </T>
                  )}
                  {lead.alternate && (
                    <View style={{ ...row, gap: 5 }}>
                      <Icon name="resolved" color={ink.fuel.ok} />
                      <T flex size={sizes.control} color={ink.trace} lines={3}>
                        {lead.alternate}
                      </T>
                    </View>
                  )}
                </View>
                {!!action && !sizes.finger && (
                  <View style={{ ...row, gap: 3 }}>
                    <T size={sizes.control} color={ink.trace}>
                      {action}
                    </T>
                    {icon}
                  </View>
                )}
              </View>
            </TowerLine>
          </View>
        );
      })}
      {leads.length > first && (
        <View style={row}>
          <Button
            small
            quiet
            label={
              all
                ? "收起"
                : first
                  ? "再看 " + (leads.length - first) + " 条"
                  : "查看 " + leads.length + " 条动态"
            }
            on={() => expand(!all)}
          />
        </View>
      )}
    </Card>
  );
}

export function Mix({
  parts,
  total,
}: {
  parts: Pulse["parts"];
  total: number;
}) {
  const ink = useInk();
  return (
    <View
      style={{
        flexDirection: "row",
        height: 6,
        borderRadius: 3,
        overflow: "hidden",
        backgroundColor: ink.cell,
      }}
    >
      {signals.map((name) =>
        parts[name] ? (
          <View
            key={name}
            style={{
              flexGrow: parts[name] / total,
              flexBasis: 0,
              backgroundColor: ink.tones[name],
            }}
          />
        ) : null,
      )}
    </View>
  );
}

export function TowerLine({
  label,
  on,
  expanded,
  accent,
  children,
}: {
  label: string;
  on?: () => void;
  expanded?: boolean;
  accent?: string;
  children: React.ReactNode;
}) {
  const ink = useInk();
  const sizes = useSizes();
  const [hover, setHover] = useState(false);
  const [focused, focus] = useState(false);
  const style = {
    gap: 4,
    minHeight: Math.max(44, sizes.hit),
    justifyContent: "center" as const,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: focused ? ink.trace : expanded ? ink.chipEdge : "transparent",
    ...(accent ? { borderLeftWidth: 3, borderLeftColor: accent } : {}),
    backgroundColor: hover ? ink.hover : expanded ? ink.chip : ink.panel,
  };
  if (!on) return <View style={style}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded }}
      aria-expanded={expanded}
      onPress={on}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      onFocus={() => keyboardFocus() && focus(true)}
      onBlur={() => focus(false)}
      style={({ pressed }) => ({
        ...style,
        cursor: "pointer",
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {children}
    </Pressable>
  );
}
