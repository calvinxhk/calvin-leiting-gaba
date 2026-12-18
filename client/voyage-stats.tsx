import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { Icon as Graphic } from "@getpaseo/plugin/client/ui";
import { ageBands } from "../shared/flight";
import {
  timings,
  type Report,
  type Period,
  type Timings,
} from "../shared/outcomes";
import { Icon, Tool } from "./icons";
import { row, T, useInk, useSizes, wrap } from "./ui";
import { orbitRing } from "./voyage-art";
import { GitHubLink } from "./voyage-link";
import { amount, elapsed, waitingLink } from "./voyage-model";

export function TimingCard({ days, report }: { days: Period; report: Report }) {
  const ink = useInk();
  const sizes = useSizes();
  const get = useRpc(timings);
  const [result, set] = useState<Timings>();
  const [attempt, retry] = useState(0);
  const total = report.merged.total;
  const { asOf, flow } = report;
  useEffect(() => {
    let active = true;
    if (!total || !flow.trend) return;
    void get({ days, asOf })
      .catch(() => null)
      .then((value) => {
        if (active) set(value);
      });
    return () => {
      active = false;
    };
  }, [days, asOf, get, attempt, total, flow.trend]);
  const times =
    result && result.underHour + result.oneTo24Hours + result.longer === total;
  const groups =
    result && times
      ? [
          {
            label: "不足 1 小时",
            count: result.underHour,
            color: ink.tones.本轮结束,
          },
          {
            label: "1 小时到 1 天",
            count: result.oneTo24Hours,
            color: ink.trace,
          },
          {
            label: "已满 1 天",
            count: result.longer,
            color: ink.tokens.output,
          },
        ]
      : null;
  return (
    <View
      role="group"
      aria-label="采纳用时"
      style={{
        gap: 9,
        backgroundColor: ink.panel,
        borderRadius: 12,
        padding: 12,
      }}
    >
      <View style={{ ...wrap, justifyContent: "space-between" }}>
        <View style={row}>
          <Icon name="clock" role="symbol" color={ink.tones.本轮结束} />
          <T bold size={sizes.title + 1} color={ink.paper}>
            从提出到采纳
          </T>
        </View>
        {result && groups && (
          <T
            tabular
            bold
            size={sizes.title}
            lines={2}
            color={ink.tones.本轮结束}
          >
            一半用时不超过 {elapsed(result.medianSeconds)}
          </T>
        )}
      </View>
      {groups ? (
        <View style={{ gap: 7 }}>
          {groups.map(({ label, count, color }) => (
            <View key={label} style={row}>
              <View style={{ minWidth: 0, flex: 1.35 }}>
                <T size={sizes.control} lines={2} color={ink.soft}>
                  {label}
                </T>
              </View>
              <View
                style={{
                  flex: 1.35,
                  height: 8,
                  borderRadius: 5,
                  backgroundColor: ink.edge,
                  overflow: "hidden",
                }}
              >
                {count > 0 && (
                  <View
                    testID="duration-bar"
                    style={{
                      height: 8,
                      borderRadius: 5,
                      backgroundColor: color,
                      width: ((count / total) * 100 + "%") as `${number}%`,
                    }}
                  />
                )}
              </View>
              <View style={{ minWidth: 47, alignItems: "flex-end" }}>
                <T tabular bold size={sizes.control} color={ink.paper}>
                  {amount(count)} 项
                </T>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <View style={row}>
          <T flex lines={3} size={sizes.control} color={ink.soft}>
            {!total
              ? "这段时间还没有改动获采纳"
              : !flow.trend
                ? "时间记录暂未对齐，请刷新重试"
                : result === undefined
                  ? "正在核对 " + amount(total) + " 项改动的用时…"
                  : "用时记录不完整，暂不显示"}
          </T>
          {!!total && flow.trend && result !== undefined && (
            <Tool
              icon="rotateRight"
              label="重试采纳用时"
              on={() => {
                set(undefined);
                retry((v) => v + 1);
              }}
            />
          )}
        </View>
      )}
    </View>
  );
}

export function WaitingCard({ report }: { report: Report }) {
  const ink = useInk(),
    sizes = useSizes();
  const waiting = report.flow.waiting;
  const captions = {
    recent: "未满 1 天",
    week: "1 到 7 天",
    older: "已满 7 天",
  };
  const colors = {
    recent: ink.trace,
    week: ink.tokens.output,
    older: ink.tones.待回答,
  };
  const parts = ageBands.map((key) => ({
    key,
    color: colors[key],
    count: waiting?.[key] ?? 0,
    label: captions[key],
  }));
  const total = parts.reduce((acc, p) => acc + p.count, 0);
  const ringSize = sizes.finger ? 80 : 92;
  return (
    <View
      role="group"
      aria-label="当前待处理改动"
      style={{
        gap: 5,
        backgroundColor: ink.panel,
        borderRadius: 12,
        padding: 12,
      }}
    >
      <View style={{ ...wrap, justifyContent: "space-between" }}>
        <View style={row}>
          <Icon name="overview" role="symbol" color={ink.tones.待回答} />
          <T bold size={sizes.title + 1} color={ink.paper}>
            仍在等待的改动
          </T>
        </View>
        <T size={sizes.secondary} lines={2} color={ink.soft}>
          当前全部 · 不含草稿
        </T>
      </View>
      {!waiting ? (
        <T size={sizes.control} color={ink.soft}>
          待处理记录暂不可用，请刷新重试
        </T>
      ) : !total ? (
        <T size={sizes.control} color={ink.soft}>
          目前没有等待采纳的改动
        </T>
      ) : (
        <View style={{ ...row, gap: 12 }}>
          <View
            style={{
              width: ringSize,
              height: ringSize,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <View style={{ position: "absolute", left: 0, top: 0 }}>
              <Graphic
                icon={orbitRing(parts, ink.edge)}
                size={ringSize}
                color={ink.paper}
              />
            </View>
            <T tabular bold size={total >= 1000 ? 14 : 22} color={ink.paper}>
              {amount(total)}
            </T>
            <T size={sizes.secondary} color={ink.soft}>
              项
            </T>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            {parts.map(({ key, count, label, color }) => {
              const line = (
                <>
                  <View
                    style={{
                      width: 7,
                      height: 7,
                      backgroundColor: color,
                      borderRadius: 4,
                    }}
                  />
                  <T flex lines={2} size={sizes.control} color={ink.soft}>
                    {label}
                  </T>
                  <T
                    tabular
                    bold
                    size={sizes.control}
                    color={key === "older" && count ? color : ink.paper}
                  >
                    {amount(count)} 项
                  </T>
                </>
              );
              return count ? (
                <GitHubLink
                  key={key}
                  label={
                    "在 GitHub 查看提出" +
                    label +
                    "的 " +
                    count +
                    " 项待处理改动"
                  }
                  url={waitingLink(report, key)}
                >
                  {line}
                </GitHubLink>
              ) : (
                <View
                  key={key}
                  style={{
                    ...row,
                    gap: 4,
                    paddingLeft: 5,
                    paddingRight: sizes.action + 9,
                    minHeight: sizes.hit,
                  }}
                >
                  {line}
                </View>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
}
