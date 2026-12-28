# 网站快照与版本对比

在仓库根目录运行：

~~~powershell
npm run snapshot
~~~

不依赖 npm 包；已安装 Python 3.10 或更新版本时也可直接运行：

~~~powershell
python tools/site_snapshot.py
~~~

每次启动抓取一次并退出，不是后台常驻任务。脚本先读取当前公开入口页面，发现版本化游戏地址，再抓取静态资源。若入口没有给出游戏地址，使用配置中的备用地址并跟随 HTTP 跳转，不把备用地址中的版本号当作最新版本。

## 自动对比顺序

1. 有 .site-snapshots/latest.json 时，与它指向的上一份成功快照对比。
2. 新克隆没有本地历史时，与仓库 snapshots/baseline.zip 对比。
3. 两者都没有时，保存第一份快照，作为下次对比的基线。

每次建立新目录，不覆盖旧快照。只有已声明资源全部获取、解析和哈希校验通过，且抓取前后发布指针、入口、主脚本包、模组清单一致，才更新 latest.json。发布切换或下载失败时保留不完整记录，旧的成功基线保持不变。

## 抓取内容和完整性边界

- 平台入口 HTML、游戏入口 HTML。
- HTML 中声明的脚本、预加载、样式、图标、manifest、图片和媒体资源。
- CSS 中的 url() 和 @import 依赖。
- mods/index.json 中每个模组 files 数组声明的全部文件，包括音频、贴图和代码，不只抓当前启用的模组。
- 三个主脚本包，以及从包内 JSON 数组安全解出的独立模块。只解析 JSON，不 eval、不执行下载的 JavaScript。
- 已配置域名上的完整静态路径字面量，包括 worker、额外 JSON 和脚本路径；这种推断可能遇到内嵌压缩包的成员名、导出文件名、废弃路径，失败项另行保留。
- HTTP 日期、ETag、Last-Modified、原地址、跳转后的地址、长度、SHA-256、发现来源。

这里的完整快照指公开入口能够声明、列举或静态发现的资源图。不获取服务端源码、登录后的个人数据、API 业务数据，也不能枚举服务器上不可发现的文件。通过运行期字符串拼接才能知道的路径，必要时补充 tools/site-snapshot.json 的 seed_paths。失败和排除项不会隐藏。

HTTP 压缩传输会先做 gzip/deflate 解码，保存解压后的实体字节；不会重新格式化源文件。下载不带浏览器 Cookie、不登录、不运行网站代码。配置中的 allowed_origins 限制域名，默认 6 并发、单文件 32 MiB、总实体 512 MiB、最多 2000 个请求地址；触及上限标记不完整。修改范围或上限应记录原因。

## 输出目录

~~~text
.site-snapshots/
  latest.json
  时间戳-随机标识/
    manifest.json
    files/
      platform/index.html
      game/index.html
      game/js/pack1.js
      game/mods/...
      external/域名/...
    modules/js/...
    comparison/
      comparison.json
      report.md
      diffs/...
~~~

压缩快照从 manifest.json 开始，布局与单个快照目录相同；不包含对前一份快照的本地绝对路径报告。原文件、解包模块和校验清单全部保留。完整历史只留在本机，初始可移植压缩包和清单提交到仓库。

## AI 阅读报告的方法

1. 执行命令，检查退出码；不要仅看到游戏版本号就下结论。
2. 阅读新 manifest.json 的 complete_declared_graph、failures、excluded、discovery_errors、consistency_checks。required=true 的失败会令本次抓取不完整；推断 URL 的失败不能忽略，但不等同于模组清单资源缺失。
3. 阅读 comparison/report.md，再读取 comparison.json 的资源和模块变化列表。
4. 使用逻辑文件路径比较，所以网站发布目录从 vA 变成 vB 不会把所有游戏文件误报为新增。
5. changed 是哈希变化，added 是资源图新增；no_longer_referenced 是完整新资源图不再引用，不能解释成服务端文件已删除；不完整比较使用 not_observed，不能解释成删除。
6. 对 changed 文件查看 diff 和原始前后文件。普通多行源码生成 unified diff；大型压缩单行代码生成有限字节上下文及首处变化偏移、变化跨度，明确标注并非完整补丁。跨度不等于精确修改次数。
7. 区分发布标识、固定值、文案、资源、代码逻辑变化。只有进一步阅读证据才能解释作用；不要从哈希变化自动推断功能变化、服务端更新或运行期检测结果。

## 常用命令

检查仓库初始快照的全部文件哈希，无网络请求：

~~~powershell
python tools/site_snapshot.py --verify snapshots/baseline.zip
~~~

手动指定上一份快照：

~~~powershell
python tools/site_snapshot.py --previous snapshots/baseline.zip
~~~

离线比较任意两个快照目录、manifest.json 或 ZIP：

~~~powershell
python tools/site_snapshot.py --compare snapshots/baseline.zip .site-snapshots/某次快照目录 --report-dir .site-snapshots/manual-report
~~~

显式保存另一份可移植快照，不覆盖初始基线：

~~~powershell
python tools/site_snapshot.py --archive .site-snapshots/new-baseline.zip --export-manifest .site-snapshots/new-baseline-manifest.json
~~~

archive 和 export-manifest 的目标若已存在会报错，改用新文件名。压缩包生成后会重新读取并逐文件核验。若快照不完整，不会生成新的基线压缩包或更新 latest.json。

修改配置、并发、超时、抓取上限、备用地址、允许域名：编辑 tools/site-snapshot.json，或通过 --config 指定另一份配置。--root 可以使用新的本地历史目录。

## 退出码与故障恢复

| 退出码 | 含义 |
| --- | --- |
| 0 | 操作成功；在线抓取时已声明静态资源图完整、校验通过 |
| 1 | 参数、网络入口、校验、写入或运行错误 |
| 2 | 已保存本次记录，但存在必需资源缺失、解析错误、限制触发或抓取期间版本漂移 |

有 capture.lock 表示同一历史目录已有一次抓取，禁止并发修改 latest.json。异常中断留下锁时，先确认 PID 对应进程已结束，再删除该历史目录里的 capture.lock；不要删除旧快照。哈希错误时保留现场，使用 --root 选择新目录并显式指定经过核验的 --previous，不要直接改清单里的哈希绕过校验。

## 回归

~~~powershell
npm run test:snapshot
~~~

测试只启动本机 HTTP 服务器，覆盖发布地址发现、跳转、压缩传输、CSS 和模组清单依赖、脚本包静态解包、逻辑路径对比、可移植基线、抓取失败保留旧指针、版本漂移、哈希损坏、上限与锁。不会访问线上游戏。
