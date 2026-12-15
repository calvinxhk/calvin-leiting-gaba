# 星港 ORBIT 的交付约定

- 每批功能同时完成桌面和移动端的操作流程。检查窄屏、横屏、触控目标、滚动到底和返回路径，涉及输入时也检查键盘操作。
- 交付前运行 `npm run typecheck`、`npm test` 和 `npm run test:mobile`。界面验证使用离线样例，说明哪些部分还没有经过真机验证。
- 默认将本批改动提交到独立分支并推送至 GitHub，创建 PR 合并到 `main`。核对合并结果并同步本地 `main`。仓库公开，只发布本次工作涉及的文件，截图和示例使用模拟数据。
- 本机 Paseo 从当前目录加载插件时，合并后执行 `paseo plugin reload calvin-leiting-gaba` 并检查加载状态。
