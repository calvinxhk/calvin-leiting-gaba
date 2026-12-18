// One order for the sidebar, keyboard navigation and tower counters.
export const stageLabels = {
  running: "航行中",
  need: "待应答",
  finished: "已靠港",
  all: "全舰队",
} as const;
export type Focus = keyof typeof stageLabels;
export const focuses = Object.keys(stageLabels) as Focus[];

export const descriptions: Record<Focus, string> = {
  running: "正在启动、执行，或仍在等待后台作业和子任务完成",
  need: "有待回答的问题、待确认的请求或需要处理的异常",
  finished: "本轮结束、已休眠或空闲，且没有待处理请求。常驻服务可继续运行",
  all: "当前范围内未归档的全部会话",
};
