// SDK errors cross the plugin boundary. Use the daemon's code, never the
// wording of a host's message, to tell a refusal from a transient failure.
export function accessDenied(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "access_denied"
  );
}
