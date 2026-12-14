import type { Config } from "./model";

// How much each row says, as one choice. Picking one replaces the fields of
// every level; rows the user tuned one by one keep their own.
export const densities = {
  精简: {
    product: ["待处理"],
    host: [],
    folder: ["会话数"],
    agent: ["状态"],
  },
  标准: {
    product: ["会话数", "待处理"],
    host: ["工作区数"],
    folder: ["分支", "标签", "会话数"],
    agent: ["状态", "提供方", "活动时间"],
  },
  详细: {
    product: ["会话数", "待处理", "执行中"],
    host: ["工作区数", "会话数"],
    folder: ["分支", "标签", "会话数", "最近提问"],
    agent: ["状态", "提供方", "模型", "活动时间", "分支"],
  },
} satisfies Record<string, Config["fields"]>;
export type Density = keyof typeof densities;
export const densityNames = Object.keys(densities) as Density[];

const same = (left: string[], right: string[]) =>
  left.length === right.length && left.every((field) => right.includes(field));

// Undefined once the user has picked fields by hand.
export function densityOf(config: Config): Density | undefined {
  return densityNames.find((name) =>
    (Object.keys(densities[name]) as (keyof Config["fields"])[]).every(
      (level) => same(config.fields[level], densities[name][level]),
    ),
  );
}

export function setDensity(config: Config, name: Density): Config {
  const preset = densities[name];
  return {
    ...config,
    fields: {
      product: [...preset.product],
      host: [...preset.host],
      folder: [...preset.folder],
      agent: [...preset.agent],
    },
  };
}
