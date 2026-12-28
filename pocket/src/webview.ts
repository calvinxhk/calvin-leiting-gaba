// Stock Android 10 ships an older WebView. Import just the missing standards
// needed by the UI and the pinned SDK before either one evaluates.
import "core-js/modules/es.array.at.js";
import "core-js/modules/es.string.at-alternative.js";
import "core-js/modules/es.string.match-all.js";
import "core-js/modules/es.string.replace-all.js";
import "core-js/modules/es.object.has-own.js";
import "core-js/modules/es.promise.all-settled.js";
import { v4 } from "uuid";

if (typeof crypto.randomUUID !== "function") {
  // Pass options to use uuid's getRandomValues path, not its native fast path.
  Object.defineProperty(crypto, "randomUUID", { value: () => v4({}), configurable: true });
}
