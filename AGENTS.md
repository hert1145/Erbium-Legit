# 项目版本约定

- 侧栏保留版本号显示。
- 界面版本和扩展 manifest 的 `version` 使用纯数字版本号，例如 5.21、5.3、4.7。
- 不添加 disabler、fix、patched 或其他变更说明后缀；变更说明写在提交信息或更新文档中。

# 中英文文案约定

- 模块名采用客户端常用术语，例如 Bhop / 兔子跳、Kill Aura / 杀戮光环；不要将兔子跳简化为自动跳跃。
- 中英文介绍同步维护，说明实际作用、触发条件和关键选项，避免只复述标题或暴露无关实现细节。
- Disabler 在两种语言中均保持为 Disabler，不加反注入等前缀。
- Name Tags 的中文固定为“名称标签”，不用“名牌”。以本项目实际实现为准，不从其他客户端引入不存在的功能或效果承诺。
- 已有危险标记使用 Risk / 危险，文字和悬停说明都应随语言切换；不要给没有标记的模块额外添加标记。

# 网站更新与静态快照（AI 必读）

- 用户要求检查网站最新版本或哪里更新时，在仓库根目录运行 npm run snapshot；用 python tools/site_snapshot.py 也一样。不要根据旧聊天、旧版本号或 HTTP 日期猜测。
- 脚本启动即抓取当前发布版本，并自动与本地上一份成功快照对比；新克隆没有本地历史时，自动使用 snapshots/baseline.zip。正常运行不需要手动指定版本或前一份目录。
- 先检查退出码与 manifest.json：0 表示已声明资源图完整且校验通过；2 表示抓取不完整，不更新 latest.json；1 表示运行失败。检查 failures、excluded、discovery_errors 和 consistency_checks，不能把推断路径失败当作已声明文件成功下载。
- 读取命令输出的 comparison/report.md 与 comparison.json，按 changed / added / no_longer_referenced / not_observed 区分结果，再查看 diffs 和保存的原文件。no_longer_referenced 仅表示新资源图未再引用；不证明服务器删除了文件。
- 比较依据为原始解压 HTTP 实体字节的 SHA-256。三个脚本包另外安全解析 JSON 字面量，保存并逐模块对比，不执行网站 JavaScript。压缩单行代码的差异可能是有限上下文摘要，应结合完整前后文件核实，不能把摘要当完整补丁。
- 报告注明当前游戏版本、前一版本、抓取时间、范围和未获取项。常量、发布标识变化不能直接说成检测逻辑更新；公开客户端无变化不能推断服务端无变化。
- 本地后续快照在 .site-snapshots/，由 Git 忽略；仓库保留一份已校验的初始 baseline.zip 供新机器复现。不要覆盖初始基线或把每次大快照自动提交。用户要求保存新基线时，另取文件名显式 --archive，并核对哈希。
- 详细命令、文件格式、完整性边界和恢复方法见 docs/website-snapshots.md。脚本测试：npm run test:snapshot。
