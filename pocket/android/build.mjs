import { execFileSync } from "node:child_process";
import { randomBytes, createHash } from "node:crypto";
import { access, chmod, copyFile, cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const pkg = JSON.parse(await readFile("package.json", "utf8"));
const [major, minor, patch] = pkg.version.split(".").map(Number);
const versionCode = major * 1000000 + minor * 1000 + patch;
const sdk =
  process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(homedir(), "Library/Android/sdk");
const tools = join(sdk, "build-tools/36.0.0");
const platform = join(sdk, "platforms/android-36/android.jar");
const jdk = process.env.JAVA_HOME || join(homedir(), "Library/Android/orbit-tools/jdk-21/Contents/Home");
const out = resolve("android/out");
const apk = join(out, "Orbit-Pocket-" + pkg.version + ".apk");
const dir = resolve(process.env.ORBIT_SIGNING_DIR || join(homedir(), ".android/orbit-pocket"));
const keystore = join(dir, "orbit.p12"),
  pass = join(dir, "password");
const opts = {
  stdio: "inherit",
  env: { ...process.env, JAVA_HOME: jdk, PATH: join(jdk, "bin") + ":" + process.env.PATH },
};
function run(tool, ...args) {
  const path = ["javac", "keytool"].includes(tool)
    ? join(jdk, "bin", tool)
    : tool === "zip"
      ? tool
      : join(tools, tool);
  execFileSync(path, args, opts);
}
async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}
if (
  !(await exists(platform)) ||
  !(await exists(join(tools, "d8"))) ||
  !(await exists(join(jdk, "bin", "javac")))
)
  throw new Error("请配置 ANDROID_HOME、JAVA_HOME 并安装 SDK 36 和 Build Tools 36.0.0");
if (dir.startsWith(resolve("..") + "/") || dir === resolve(".."))
  throw new Error("签名目录必须位于仓库外");
process.umask(0o077);
await rm(out, { recursive: true, force: true });
for (const folder of ["classes", "dex", "src"]) await mkdir(join(out, folder), { recursive: true });
await cp("android/res", join(out, "res"), { recursive: true });
await mkdir(join(out, "res/drawable-nodpi"));
await copyFile("../client/orbit.png", join(out, "res/drawable-nodpi/orbit.png"));
run("aapt2", "compile", "--dir", join(out, "res"), "-o", join(out, "resources.zip"));
const base = join(out, "base.apk");
run(
  "aapt2",
  "link",
  "-I",
  platform,
  "--manifest",
  "android/AndroidManifest.xml",
  "--version-code",
  String(versionCode),
  "--version-name",
  pkg.version,
  "--java",
  join(out, "src"),
  "-A",
  "dist",
  "-o",
  base,
  join(out, "resources.zip"),
);
async function files(dir, extension) {
  return (await readdir(dir, { recursive: true }))
    .filter((f) => f.endsWith(extension))
    .map((f) => join(dir, f))
    .sort();
}
run(
  "javac",
  "--release",
  "11",
  "-encoding",
  "UTF-8",
  "-classpath",
  platform,
  "-d",
  join(out, "classes"),
  ...(await files("android/src", ".java")),
  ...(await files(join(out, "src"), ".java")),
);
run(
  "d8",
  "--release",
  "--min-api",
  "29",
  "--lib",
  platform,
  "--output",
  join(out, "dex"),
  ...(await files(join(out, "classes"), ".class")),
);
run("zip", "-q", "-j", base, ...(await files(join(out, "dex"), ".dex")));
const aligned = join(out, "aligned.apk");
run("zipalign", "-f", "-P", "16", "4", base, aligned);

if (!(await exists(dir))) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await writeFile(pass, randomBytes(36).toString("hex") + "\n", { mode: 0o600, flag: "wx" });
  run(
    "keytool",
    "-genkeypair",
    "-keystore",
    keystore,
    "-storetype",
    "PKCS12",
    "-storepass:file",
    pass,
    "-alias",
    "orbit",
    "-keyalg",
    "RSA",
    "-keysize",
    "3072",
    "-validity",
    "10000",
    "-dname",
    "CN=Orbit Pocket",
  );
  await chmod(keystore, 0o600);
} else if (!(await exists(keystore)) || !(await exists(pass))) {
  throw new Error("签名目录已有数据但缺少密钥或密码，请恢复原签名资料");
}
run(
  "apksigner",
  "sign",
  "--ks",
  keystore,
  "--ks-key-alias",
  "orbit",
  "--ks-pass",
  "file:" + pass,
  "--v4-signing-enabled",
  "false",
  "--out",
  apk,
  aligned,
);
run("apksigner", "verify", "--verbose", "--print-certs", apk);
run("zipalign", "-c", "-P", "16", "4", apk);
console.log("APK", apk);
console.log(
  "SHA256",
  createHash("sha256")
    .update(await readFile(apk))
    .digest("hex"),
);
