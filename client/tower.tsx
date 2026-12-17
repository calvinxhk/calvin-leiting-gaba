import React, { useState, type ReactNode } from "react";
import { View } from "react-native";
import {
  busiestProject,
  type Lead,
  type Pulse,
  type Severity,
} from "./foresight";
import { Icon } from "./icons";
import { signals } from "./signals";
import { span } from "./usage";
import { Button, T, row, wrap, useInk, useSizes } from "./ui";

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
  const visible = all ? leads : leads.slice(0, shown);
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
            style={{
              ...wrap,
              gap: 10,
              padding: 10,
              paddingLeft: 12,
              borderRadius: 12,
              backgroundColor: ink.panel,
              borderLeftWidth: 3,
              borderLeftColor: color,
            }}
          >
            <View
              style={{ flexGrow: 1, flexShrink: 1, flexBasis: 220, gap: 3 }}
            >
              <View style={{ ...row, gap: 8, alignItems: "flex-start" }}>
                <View style={{ paddingTop: 2 }}>
                  <T bold size={sizes.secondary} color={color}>
                    {lead.kind}
                  </T>
                </View>
                <T flex bold lines={2} color={ink.paper}>
                  {lead.title}
                </T>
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
            {!!action && (
              <Button
                small
                label={action}
                help={action + " · " + lead.title}
                on={() => (lead.target ? open(lead) : fuel?.(lead.fuel))}
              />
            )}
          </View>
        );
      })}
      {leads.length > shown && (
        <View style={row}>
          <Button
            small
            quiet
            label={all ? "收起" : "再看 " + (leads.length - shown) + " 条"}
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

const projectsShown = 6;

function since(age: number | undefined) {
  if (age === undefined) return "时间未知";
  return age < 60_000 ? "刚刚" : span(age) + "前";
}

// The only per-project view in the tower: what each project is made of now,
// and how fresh its activity is.
export function PulseCard({ rows, empty }: { rows: Pulse[]; empty: string }) {
  const ink = useInk();
  const sizes = useSizes();
  const [all, expand] = useState(false);
  const [width, measure] = useState(0);
  const single = width >= 560;
  const visible = all ? rows : rows.slice(0, projectsShown);
  const busiest = busiestProject(rows);
  return (
    <Card label="项目动向">
      <Heading name="项目动向">
        <T tabular size={sizes.control} color={ink.trace}>
          {rows.length} 个项目
        </T>
      </Heading>
      {!rows.length && (
        <T lines={3} size={sizes.control} color={ink.soft}>
          {empty}
        </T>
      )}
      <View
        onLayout={(event) => measure(event.nativeEvent.layout.width)}
        style={{ gap: 6 }}
      >
        {visible.map((item) => {
          const figures = [
            item.need ? "等你 " + item.need : "",
            item.running ? "在跑 " + item.running : "",
            "近 1 小时 " + item.hour,
            "共 " + item.total,
          ].filter(Boolean);
          const label =
            item.name +
            " · " +
            figures.join("，") +
            " · " +
            item.hosts +
            " 台主机 · 最后活动 " +
            since(item.latest);
          const name = (
            <View style={{ ...row, gap: 6, flex: single ? 1 : undefined }}>
              <T bold flex lines={1} color={ink.paper}>
                {item.name}
              </T>
              {item === busiest && (
                <T size={sizes.secondary} color={ink.trace}>
                  最活跃
                </T>
              )}
              {item.quiet && (
                <T size={sizes.secondary} color={ink.soft}>
                  沉寂
                </T>
              )}
            </View>
          );
          const facts = (
            <View style={{ ...wrap, columnGap: 10, rowGap: 3 }}>
              {!!item.need && (
                <T tabular bold size={sizes.control} color={ink.fuel.warning}>
                  等你 {item.need}
                </T>
              )}
              {!!item.running && (
                <T tabular size={sizes.control} color={ink.tones["执行中"]}>
                  在跑 {item.running}
                </T>
              )}
              <T tabular size={sizes.control} color={ink.soft}>
                近 1 小时 {item.hour} · 共 {item.total}
              </T>
              <T tabular size={sizes.secondary} color={ink.soft}>
                {since(item.latest)}
              </T>
            </View>
          );
          return (
            <View
              key={item.key}
              role="group"
              aria-label={label}
              style={{
                gap: 6,
                paddingVertical: 8,
                paddingHorizontal: 10,
                borderRadius: 10,
                backgroundColor: ink.panel,
              }}
            >
              {single ? (
                <View style={{ ...row, gap: 14 }}>
                  {name}
                  <View style={{ width: 140 }}>
                    <Mix parts={item.parts} total={item.total} />
                  </View>
                  {facts}
                </View>
              ) : (
                <>
                  {name}
                  <Mix parts={item.parts} total={item.total} />
                  {facts}
                </>
              )}
            </View>
          );
        })}
      </View>
      {rows.length > projectsShown && (
        <View style={row}>
          <Button
            small
            quiet
            label={all ? "收起" : "显示全部 " + rows.length + " 个项目"}
            on={() => expand(!all)}
          />
        </View>
      )}
      {!!rows.length && (
        <View style={{ ...wrap, columnGap: 12, rowGap: 4 }}>
          {signals.map((name) => (
            <View key={name} style={{ ...row, gap: 5 }}>
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: ink.tones[name],
                }}
              />
              <T size={sizes.secondary} color={ink.soft}>
                {name}
              </T>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}
