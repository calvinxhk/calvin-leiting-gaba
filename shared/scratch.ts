// A session started from scratch lives in a folder the host sets aside for it
// and belongs to no project. Paseo 0.22 added this kind of workspace.
export const scratchSource = "managed_directory";

// Unnamed, such a workspace would show the host's folder ID. The time it was
// opened says more, and the user can rename it like any other.
export function scratchTitle(now = new Date()) {
  const two = (value: number) => String(value).padStart(2, "0");
  return (
    "从头开始 " +
    two(now.getMonth() + 1) +
    "-" +
    two(now.getDate()) +
    " " +
    two(now.getHours()) +
    ":" +
    two(now.getMinutes())
  );
}
