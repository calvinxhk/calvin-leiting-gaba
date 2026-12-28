import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import type { AgentPermissionRequest, AgentPermissionResponse } from "@getpaseo/protocol/agent-types";
import { answerQuestions, questions } from "./model.ts";
import { Problem, Spinner } from "./ui.tsx";

type Decision = { label: string; result: AgentPermissionResponse };
export function Permission({
  request: req,
  reply,
  close,
  locked,
}: {
  request: AgentPermissionRequest;
  reply: (r: AgentPermissionResponse) => Promise<void>;
  close: () => void;
  locked: boolean;
}) {
  const qs = req.kind === "question" ? questions(req) : null;
  const [choices, select] = useState<string[][]>(() => qs?.map(() => []) ?? []);
  const [other, write] = useState<string[]>(() => qs?.map(() => "") ?? []);
  const [confirm, choose] = useState<Decision>();
  const [busy, setBusy] = useState(false),
    [error, fail] = useState(false);
  const detail = JSON.stringify(
    req.input && req.detail ? { input: req.input, detail: req.detail } : (req.input ?? req.detail ?? {}),
    null,
    2,
  );
  const oversized = detail.length > 16000;
  const answer = qs?.map((q, i) => {
    const typed = other[i]?.trim();
    return typed ? [...(q.multiSelect ? choices[i] : []), typed] : choices[i];
  });
  async function send(data: AgentPermissionResponse) {
    if (busy || locked) return;
    setBusy(true);
    fail(false);
    try {
      await reply(data);
      close();
    } catch {
      fail(true);
      setBusy(false);
    }
  }
  const actions: Decision[] = req.actions?.length
    ? req.actions.map((a) => ({
        label: a.label,
        result: { behavior: a.behavior, selectedActionId: a.id },
      }))
    : [
        { label: "拒绝", result: { behavior: "deny" } },
        { label: "允许本次", result: { behavior: "allow" } },
      ];
  return (
    <div className="group approval">
      <div className="inline amber">
        <ShieldCheck size={19} />
        {req.title || req.name}
      </div>
      {req.description && <p>{req.description}</p>}
      {qs
        ? qs.map((q, i) => (
            <fieldset key={i} disabled={busy || locked}>
              <legend>{q.question}</legend>
              {q.options.map((o) => (
                <label key={o.label} className="answer">
                  <input
                    type={q.multiSelect ? "checkbox" : "radio"}
                    name={"answer-" + i}
                    checked={choices[i].includes(o.label)}
                    onChange={(e) => {
                      const arr = q.multiSelect
                        ? e.target.checked
                          ? [...choices[i], o.label]
                          : choices[i].filter((a) => a !== o.label)
                        : [o.label];
                      select(choices.map((a, j) => (j === i ? arr : a)));
                      if (!q.multiSelect) write(other.map((t, j) => (j === i ? "" : t)));
                    }}
                  />
                  <span>
                    {o.label}
                    {o.description && <small>{o.description}</small>}
                  </span>
                </label>
              ))}
              {q.free && (
                <input
                  placeholder="填写自己的回答"
                  aria-label={"回答 · " + q.question}
                  maxLength={1200}
                  value={other[i]}
                  onChange={(e) => {
                    write(other.map((t, j) => (j === i ? e.target.value : t)));
                    if (!q.multiSelect && e.target.value)
                      select(choices.map((a, j) => (j === i ? [] : a)));
                  }}
                />
              )}
            </fieldset>
          ))
        : detail !== "{}" && (
            <pre className="details" tabIndex={0}>
              {detail.slice(0, 16000)}
            </pre>
          )}
      {error && <Problem>未确认应答结果。请求可能已经在其他设备处理，请刷新核对。</Problem>}
      {locked && <Problem>主机已断开，请在重新连接后再处理。</Problem>}
      {busy ? (
        <p className="inline">
          <Spinner />
          正在等待主机确认
        </p>
      ) : oversized || (req.kind === "question" && !qs) ? (
        <Problem>请求内容过长或格式暂不支持，请在电脑上完整查看后处理。</Problem>
      ) : answer ? (
        <button
          className="primary"
          disabled={locked || answer.some((a) => !a.length)}
          onClick={() => void send(answerQuestions(req, answer))}
        >
          提交回答
        </button>
      ) : confirm ? (
        <div className="group">
          <p>确认向主机提交「{confirm.label}」？</p>
          <div className="actions">
            <button className="secondary" onClick={() => choose(undefined)}>
              返回
            </button>
            <button className="primary" disabled={locked} onClick={() => void send(confirm.result)}>
              确认{confirm.label}
            </button>
          </div>
        </div>
      ) : (
        <div className="actions">
          {actions.map((a, i) => (
            <button
              key={i}
              className={a.result.behavior === "allow" ? "primary" : "secondary"}
              disabled={locked}
              onClick={() => choose(a)}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
