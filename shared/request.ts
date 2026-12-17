export function requestKind({ kind, name }: { kind?: string; name?: string }) {
  if (
    kind === "question" ||
    name === "request_user_input_async" ||
    name === "request_user_input" ||
    name === "AskUserQuestion"
  )
    return "question";
  return kind === "tool" ? "tool" : "confirm";
}
