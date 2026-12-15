# 侧栏大星港

[昼夜预览](../docs/station-motion.mp4)按实际转速播放。左侧栏底部的内环与桁架每 78 秒转一圈。外壳、对接口、天线、月面与云海都沿用原画，塔台横幅独立显示。

## 重新生成资源

在仓库根目录执行。需要 Blender 5.2、项目的 Node 依赖和 Playwright Chromium。渲染使用 Cycles，有 Metal 设备时会尝试启用。脚本默认每像素采样 128 次。

```sh
out=$(mktemp -d)
blender -b --python-exit-code 1 -P art/rotor.py -- "$out"
node art/pack.mjs "$out"
npm run preview
node --test tests/rotor.browser.mjs
```

在 macOS 上可以将 `blender` 换成 `/Applications/Blender.app/Contents/MacOS/Blender`。

## 画面构成

1. `client/orbit-media.ts` 保存原画，也是关闭动画、解码失败时的后备画面。
2. `art/rotor.py` 构建内环、机械舱、舷窗和交叉桁架。沿轴向分别渲染前后两层，保留彼此遮光。每层都是一张完整透明图。
3. `art/pack.mjs` 以原画的 936 × 1404 坐标建立天空遮片、外壳和对接口的前景遮挡，加入固定阴影，并把两套四层 WebP 写入 `client/rotor-media.ts`。白昼图的轴心比夜景低 33 个像素。
4. `client/rotor.tsx` 将两层轮面按内缘椭圆的轴比与倾角投影。前后层沿轴向错开，共用转速和起点。网页端由 CSS 连续旋转，原生端使用 Animated 原生驱动。四层全部就绪后才显示。

检查时观察桁架从对接口背后经过，确认内环不漂移、舱体不动。变更原画构图时要一同调整遮挡轮廓、轴心和投影。
