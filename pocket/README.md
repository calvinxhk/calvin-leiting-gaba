# 星港 ORBIT 随身版

从手机或桌面浏览器连接自己的 Paseo 主机。编程工具、模型登录和工作目录留在电脑上。Android 应用把界面打包在 APK 内，用系统 WebView 显示，不需要在手机里再装一个 Paseo。原有[星港侧栏插件](../README.md)可以继续使用。

<p>
  <img src="docs/sessions.png" width="280" alt="离线演示中的双主机会话列表">
  <img src="docs/permission.png" width="280" alt="离线演示中的授权确认">
</p>

[桌面双栏预览](docs/desktop.png)使用相同的模拟数据。

## 手机上怎么用

1. 在 Android 10 或更新系统上安装自己构建或信任来源的 APK。应用名为「星港 ORBIT」，包名为 `io.github.calvinxhk.orbit`，可和官方客户端共存。旧系统建议先更新 Android 系统 WebView。首次使用可以点「先体验离线演示」，无需联网、授权或真实主机。
2. 电脑上打开 Paseo 的「设置 → 对应主机 → 配对设备」。在手机上扫描二维码、选择二维码图片或粘贴完整配对链接。核对显示的中继或直连地址。主机单独设置了密码时，展开「主机别名与密码」填写。
3. 点击「连接主机」。Android 默认在认证成功后用 Android Keystore 保护配对资料，可以取消勾选。移除主机会删除此应用中的配对和草稿。请勿公开二维码、配对链接、密码或原始日志。
4. 在列表按主机、状态、项目或模型筛选，点会话查看消息。点击「去应答」可以回复问题或核对工具操作，再确认允许或拒绝。点击「新建会话」可以选择主机上已有的工作区和模型服务，发送第一条消息。
5. 打开右上角「主机与设置」管理多台电脑、开启状态通知或查看开源许可。状态通知只在应用保持连接并收到变化时工作。系统回收进程或限制后台联网后，可能无法收到提醒。

### 连不上时

- **优先使用配对码。** 支持带主机公钥的 `#offer=`、`#connect=` 和 `relay://` 配对，使用 Paseo SDK 的 `protected` 模式。遇到旧主机不支持、主机身份变化或配对过期，请在电脑端核对和更新后重新配对。
- **手动直连。** 使用具有有效证书的 `wss://` 地址。主机还需要在 `daemon.cors.allowedOrigins` 中允许客户端的准确来源。Android 使用 `https://appassets.androidplatform.net`，桌面默认使用 `http://127.0.0.1:4178`。保留其他客户端正在使用的来源。不要添加通配符或把主机控制端口直接开放到公网。来源检查不能代替主机认证。
- **断线与重试。** 暂时断线时保留已加载的页面和内存草稿。恢复连接后自动更新。发送没有收到确认时，先在主机检查，再决定是否重试。重试原文会复用消息编号。切换会话保留草稿，退出进程、移除或重新配置连接会清空草稿。
- **页面无法显示。** 检查系统 WebView 是否可用并更新。先试离线演示，再试短会话和长会话。若还会退出，请记录手机型号、系统版本、WebView 版本、应用版本和触发步骤。排查日志时先去掉个人信息和配对数据。

## 在桌面运行

需要 Node.js 22.18+，开发验证使用 Node.js 24 和 npm 11。以下命令从仓库根目录开始。客户端与插件分别管理依赖。

```sh
cd pocket
npm ci
npm start
```

打开 [127.0.0.1:4178](http://127.0.0.1:4178)。服务只监听本机回环地址，只提供静态页面。浏览器不持久保存配对。按 Ctrl 或 ⌘ 加 K 搜索，按 Enter 打开首条匹配会话。在桌面输入消息时按 Enter 发送，Shift 加 Enter 换行。触屏的回车默认换行，点箭头发送。Esc 返回上一级。

## 构建 Android APK

在 macOS 或 Linux 使用 JDK 21、`zip` 和 [Android SDK 命令行工具](https://developer.android.com/tools/sdkmanager)。设置 `JAVA_HOME` 与 `ANDROID_HOME`，让 `sdkmanager` 位于 PATH。以下命令在 `pocket/` 中执行。适用许可需由安装者阅读并接受。

```sh
sdkmanager "platform-tools" "platforms;android-36" "build-tools;36.0.0"
npm ci
npm run android
```

`android/build.mjs` 调用 aapt2、javac、D8、zipalign 和 apksigner，验证签名并打印 APK 的 SHA-256。输出为 `android/out/Orbit-Pocket-0.1.0.apk`。版本来自 `package.json`，更新时应递增。签名密钥和随机密码首次构建时保存在仓库外的 `~/.android/orbit-pocket/`。也可通过 `ORBIT_SIGNING_DIR` 指定仓库外的新目录。请安全备份整个目录。后续覆盖安装需要相同签名，切勿把密钥或密码提交到仓库。

Apple Silicon 上可使用 Android 16 ARM64 模拟器。将 SDK 中的 `emulator`、`platform-tools` 和命令行工具加入 PATH，首次创建一个专用虚拟设备。

```sh
sdkmanager "emulator" "system-images;android-36;default;arm64-v8a"
avdmanager create avd -n Orbit_36 -k "system-images;android-36;default;arm64-v8a" -d pixel_7
emulator -avd Orbit_36 -port 5582 -camera-front emulated -camera-back emulated
```

等系统启动后，在另一个终端的 `pocket/` 目录执行以下命令。请先核对模拟器编号。

```sh
adb -s emulator-5582 install -r android/out/Orbit-Pocket-0.1.0.apk
adb -s emulator-5582 shell am start -n io.github.calvinxhk.orbit/.OrbitActivity
```

## 回归测试

```sh
npm run typecheck
npm test
npx playwright install chromium webkit
npm run test:ui
```

界面测试只用内置示例与 `tests/host.mjs` 创建的回环主机。它用官方加密通道建立会话，验证中继配对、身份不符、订阅恢复、发消息、工具应答、拒绝过期请求、新建会话和读取额度。测试不会启动模型或操作真实工作区。修改插件时还需在仓库根目录运行原有的三项检查。

已安装 APK 的专用模拟器还可以运行端到端测试。请确认应用停在首次配对页，未保存任何主机且没有待发送的草稿。测试只接受 Android 模拟器编号，通过 `adb reverse` 临时连接回环测试主机，完成收发、切到后台、断线重连、接收新消息和拒绝模拟操作。它会强制停止并重启本应用，检查临时配对没有留存。

```sh
ANDROID_SERIAL=emulator-5582 npm run test:android
```

## 当前范围

- 与 Paseo 0.22.4 对接。客户端 SDK 和协议版本一起固定，传输层集中在 `src/paseo.ts`，升级时需要重新验证连接和应答。
- 每台主机从最近的 48 个会话开始，支持加载更多，搜索和统计针对已加载的会话。新建会话从最多 100 个已加载工作区选择。
- 每页请求 24 条记录。长消息折叠，超长文本只保留预览。图片显示数量，工具显示名称和状态。消息中的 HTML、链接和插件内容不会作为网页执行。业务界面仅从 APK 或本地静态服务加载。
- 当前提供文本会话、常见授权与问答、停止任务、剩余额度和在线状态通知。完整工具输出、文件操作、终端、插件面板以及应用退出后的远程推送仍需使用原客户端。
