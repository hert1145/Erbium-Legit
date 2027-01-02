# Erbium-Legit 0.2

Erbium-Legit 是面向 Bilibili Potato Epic 的拆分源码浏览器扩展（Manifest V3）工程，当前版本为 **0.2 测试版**。

本工程只保留纯界面框架、游戏性能优化、视觉功能与 Legit 辅助功能，不包含反检测、反作弊绕过、透视或自动化战斗模块。

## 交流

QQ 交流群：**1101385756**

## 功能

### Render / 渲染

- **Watermark / 客户端水印**：显示 Erbium-Legit 主题水印，可选本地帧率与帧耗时。
- **ArrayList / 功能列表**：在屏幕边缘显示已启用功能。
- **Performance / 性能显示**：在水印旁显示本地 FPS 与帧时间。
- **Performance Boost / 性能优化**：对游戏应用强力性能优化：渲染距离最多限制为 3 区块、渲染分辨率降至 50%、关闭云与光影并切换到流畅画质；关闭时恢复游戏原设置。
- **View FOV / 镜头视野**：调整游戏镜头视野，设为 0 恢复游戏默认；不影响其他战斗逻辑。
- **Render Distance / 渲染距离**：调整游戏渲染距离（1–16 个区块），设为 0 恢复游戏原本的渲染距离。
- **Custom Skin / 自定义皮肤**：读取本地 64×64 或 64×32 PNG 皮肤，支持 Classic / Slim 模型，仅本机玩家可见，不上传、不发送给其他玩家。
- **Hand Outline / 刀光**：仅在第一人称视角下沿手臂与手持物品的整体外轮廓绘制 2D 描边，不会描出枪械内部结构；支持自定义描边颜色、开启发光并调整发光大小；不包含假防砍，不改变攻击、距离或冷却。
- **Champions 2021 / 21冠军击杀反馈**：将原版击杀图标和击杀音效替换为 VALORANT 2021 冠军赛普通击杀徽章、粒子动画与 5 档连杀音效；支持调整整体大小，并可在 HUD 编辑器中拖动位置；仅本机可见可听，不影响普通命中标记。
- **Player Highlight / 人物高亮**：将玩家、队友与人机模型替换为可分别自定义的纯色，支持排除自己与发光；发光仅对视野内未被墙体遮挡的目标显示，隔墙不发光。
- **TargetHUD / 目标信息**：命中目标时显示目标面板（名称、头像、血条和血量），约 1 秒后隐藏；准星下方常亮显示自身剩余血量。
- **No Fire Shake / 开枪无抖动**：移除开枪时的镜头抖动动画，保留原有后坐力、散布、射速与弹药逻辑，不影响近战或爆炸等其他抖动。

### Legit / 合法

- **Target Assist / 辅助瞄准**：准星靠近敌方玩家或人机时轻微降低鼠标转动速度，阻尼很小；不会自动吸附或锁定敌人，不改变后坐力与射击逻辑，对队友、隔墙目标、死亡或隐身目标无效。

### Misc / 杂项

- **GUI Scale / 菜单缩放**：调整 ClickGUI 面板缩放。
- **Horizontal Sensitivity / 水平灵敏度**：按 0–100 调整水平转向速度百分比，只影响水平移动，不改变垂直灵敏度；100 为游戏默认。
- **Chinese / 中文界面**：中英文名称、说明与界面文案同步切换。
- **Kill Feed to Chat / 淘汰信息进聊天栏**：将搜打撤模式中新出现的淘汰与状态信息同步显示到游戏聊天栏。
- **Binds / 按键绑定**：为模块设置、录制或清除快捷键。

### 界面框架

- ClickGUI 面板、搜索、主题切换、配置自动保存、配置档案导入导出、按键绑定、通知提示、HUD 编辑器与布局保存。
- 手机和平板自动显示悬浮 ClickGUI 按钮，电脑端自动隐藏；点击按钮可打开或关闭功能菜单。
- 配置保存在浏览器本地 `pe_assist_cfg_v1`；旧版遗留字段会在启动时清理。

## 安装

支持 Chrome / Edge 111 及以上版本，不需要安装 Tampermonkey 或 Violentmonkey。

1. 运行 `npm run build`，生成扩展目录 `dist/extension`；也可以从 GitHub Releases 下载 `Erbium-Legit-extension-<version>.zip` 并解压。
2. 打开 `chrome://extensions`（Edge 为 `edge://extensions`），开启“开发者模式”。
3. 点击“加载已解压的扩展程序”，选择 `dist/extension` 文件夹或解压后的扩展目录（必须直接包含 `manifest.json`）。
4. 打开 Bilibili Potato Epic 页面并刷新。

扩展启用了 `all_frames`，会注入到 Bilibili 平台页内嵌的 `bilibilitoy.com` 游戏 iframe 中。请确认扩展卡片已启用，且不要选择 `dist` 或压缩包本身作为扩展目录。

扩展通过 Manifest V3 的 `MAIN` world content script 在页面脚本之前运行，可以直接访问游戏全局对象；配置仍保存在页面本地 `localStorage`（`pe_assist_cfg_v1`），原有用户脚本配置可以继续使用。如果之前安装过油猴版，请先禁用或卸载，避免重复注入。

## 构建

需要 Node.js：

```powershell
npm run build
npm run check
```

构建输出示例：

```text
built   dist/extension/manifest.json
built   dist/extension/content.js
version 0.2
size    2925964
sha256  1DCB3A0074767BC7FD6C44A7C678E1D6BF26D86DBEFCAA3BD80F8BFD2D8CD767
```

构建是纯拼接：`build.mjs` 按 `PARTS` 顺序读取 `src/` 片段，替换字体与版本占位符后写出 `dist/extension/content.js`，并根据 `src/manifest.json` 生成 `dist/extension/manifest.json`，不做压缩或转译。请修改 `src/`、`assets/` 与构建配置，不要直接修改 `dist/` 产物。

### GitHub 云端构建

`.github/workflows/build.yml` 会在推送到 `main`、提交 PR、手动触发以及推送 `v*` 标签时运行：

- 执行 `npm run build`、`npm test` 与 `node tools/verify.mjs`。
- 将 `dist/extension` 打包为 `Erbium-Legit-extension-<version>.zip` 并生成 `.sha256` 校验文件，上传为 Actions Artifact。
- 推送 `v*` 标签（例如 `v0.2`）时自动创建 GitHub Release 并附带上述 zip 与校验文件。

## 测试

```powershell
npm run test             # 界面、配置、皮肤、刀光、人物高亮、目标信息、开枪无抖动、辅助瞄准、FOV、本地化
npm run test:ui          # 配置、目录、绑定、导入导出与旧字段清理
npm run test:skin        # 自定义皮肤
npm run test:slash       # 刀光
npm run test:champions   # 21冠军击杀反馈
npm run test:highlight   # 人物高亮
npm run test:targethud   # 目标信息
npm run test:noshake     # 开枪无抖动
npm run test:aimassist   # 辅助瞄准
npm run test:horsens     # 水平灵敏度倍率与垂直灵敏度保持
npm run test:renderdist  # 渲染距离覆盖与恢复
npm run test:perfboost   # 游戏性能优化与设置恢复
npm run test:raidfeed    # 搜打撤淘汰信息进入聊天栏
npm run test:fov         # 镜头视野
npm run test:i18n        # 中英文案与词典
npm run test:ui:browser  # 离线浏览器界面测试
npm run test:extension:browser  # 真实加载扩展目录的离线浏览器测试
npm run test:snapshot    # 网站快照工具测试
node tools/verify.mjs --browser
```

- 源码测试使用 Node 离线 VM，不需要启动游戏。
- 浏览器测试使用本机 Chrome 或 Edge，可通过 `CHROME_PATH` 指定浏览器，请求全部由离线夹具响应；其中扩展测试会以未打包方式真实加载 `dist/extension` 并验证 MAIN world 注入与站点匹配，优先使用支持命令行 `--load-extension` 的 Edge / Chromium，也可用 `EXTENSION_BROWSER_PATH` 指定。
- 测试均为离线源码与界面验证，不代表真实多人对局实测。

## 目录

```text
assets/                 字体 base64 资源
docs/                   网站快照说明与第三方许可
snapshots/              网站快照基线
src/
  manifest.json         浏览器扩展清单模板
  main.js               入口与站点检查
  core/                 配置、运行时与字体
  data/                 模块目录、中英文案、主题与默认配置
  ui/                   ClickGUI、HUD、淘汰信息转聊天、对话框、配置与国际化
  render/               View FOV、渲染距离、性能优化、自定义皮肤、刀光、人物高亮、TargetHUD、开枪无抖动
  legit/                辅助瞄准输入阻尼与水平灵敏度
  boot/                 主循环、按键与启动初始化
tests/                  Node 与浏览器回归测试
tools/                  构建校验与网站快照工具
.github/workflows/      GitHub Actions 云端构建与发布
build.mjs               构建脚本
```

## 占位符

| 占位符 | 来源 |
|---|---|
| `{{version}}` | `package.json` 的 `version`（同时用于界面与扩展清单） |
| `__GUI_CSS__` | `src/ui/gui.css` |
| `__NAVEN_OPEN_SANS__` | `assets/naven-open-sans.b64` |
| `__NAVEN_REGULAR__` | `assets/naven-regular.b64` |
| `__NAVEN_COMFORTAA__` | `assets/naven-comfortaa.b64` |
| `__FONT_RISE_ICONS__` | `assets/rise-icons.b64` |

## 网站快照

运行 `npm run snapshot` 可抓取最新公开网站静态资源并与上一份成功快照比较；新克隆默认使用 `snapshots/baseline.zip`。完整说明见 [docs/website-snapshots.md](docs/website-snapshots.md)。
