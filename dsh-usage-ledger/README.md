# dsh-usage-ledger 0.2.1

DeepSeek Harness 用量统计插件。侧栏展示全局用量，会话中的「用量」页展示本会话和子代理的消耗。按请求采集，不上传会话内容。

[中文使用说明](docs/DETAIL.zh.md) · [English guide](docs/DETAIL.md)

## 安装与更新

需要支持插件包的 DSH，Node.js 22.19 或更新版本。宿主提供 React、会话服务和存储域。插件没有额外运行时依赖。

桌面版请用 DSH Desktop 提供的命令行入口。先完全退出已初始化的桌面应用，在发布包所在目录运行以下命令。完成后重新打开应用，在插件管理器中确认「使用统计」已启用。

```powershell
dsh plugin --profile desktop add ./dsh-usage-ledger-0.2.1.tgz
```

独立安装的通用 CLI 可能不允许管理 `desktop` 配置。使用其他配置时将 `desktop` 换成目标配置名。

如果当前配置已用 `link:` 或 Junction 指向源码，更新该目录并重启宿主即可。请避免把同一插件重复注册到同一配置。升级无需手动重建。首次启动会核对旧账本并补查可读取的会话日志，历史统计可能随之调整。

## Installation

Use a DSH build with bundle support and Node.js 22.19 or later. DSH supplies React and the session and storage services. There are no additional runtime dependencies.

For an initialized desktop profile, quit Desktop and use the CLI supplied by Desktop to run the command above from the archive directory. Reopen Desktop and enable **Usage statistics**. A standalone CLI may reserve the desktop profile. For other profiles, substitute the appropriate profile name. For a linked checkout, update its files and restart the host. Keep only one active registration per profile. No manual rebuild is needed. The first launch checks the existing ledger and scans available session logs for missed calls, so historical totals may change.

## Settings

Set these keys under `config` on the `usage-ledger` entry in the active profile. Re-enable the plugin after editing.

| Key | Default | Meaning |
| --- | --- | --- |
| `retentionDays` | 30 | Local calendar days of SQLite detail, including today, 1–3650 |
| `heatmapWeeks` | 52 | Heatmap span in weeks, 4–260 |
| `backfillConcurrency` | 4 | Concurrent log readers, 1–16 |
| `factsDbPath` | empty | Optional SQLite path, defaulting to `storages/usage-ledger-facts.db` under DSH home |

To build the archive from source, run `npm pack --pack-destination ..` in the package directory. The explicit file list in `package.json` defines the release contents.
