# HW Status 与 Schedule Generator 的统一排期方案

状态（2026-10-25）：已部署并完成真实数据库迁移。线上修订 `pdc-program-management-hw-main-1025-121557` 承接 100% 正式流量。共享后端、动态 Main 表头、HW 项目级日期保存及历史迁移已启用；108 项相关测试、生产构建、上线接口检查和真实数据库回读通过。

实际结果：新建 82 份排期、更新 Parker 至版本 5，合计 83 份项目排期；From template 包含 83 个项目和 6 份旧模板，共 89 项。逐项核对 1,417 个 Main 节点及 2,442 个非空 POR/CWV 日期，HW 投影表头与已保存 Main 一致。旧 HW 原表和旧模板 JSON 保持，迁移前已创建五张隐藏备份 `Backup HW Main 20261025122622934` 及同前缀编号 1–4。

## 本次执行约定及验证

- 用户已明确：Parker 的 HW Status 与 Generator / Schedule overview 同阶段同维度日期冲突时，以 Generator / Schedule overview 为准。POR 和 CWV 分别比较；仅一方有日期时保留该日期，不用 POR 推算 CWV。
- 实际迁移结果：86 个 HW 项目，83 个有日期；新建 82 份项目排期，更新 Parker 一份，3 个无日期项目保持未发布。Parker 13 项冲突均使用现有 Generator 日期。CF、LE、TA 接入 Main 标准目录并导入原 HW 日期；其他 timelines、依赖、颜色、备注及原模板保持。
- `schedule-main.ts` 承担首次导入、稳定节点 ID 地址、Main 表头和日期投影。已发布项目的 Main 是日期事实来源；清空日期、移除节点后不回退到旧 HW 日期。Owner、Status、Phase 仍保存在原 HW 项目元数据中。
- HW 日期使用 `/api/schedule-main` 一次提交当前项目的 POR/CWV 修改，携带该项目版本。它与 Generator Save 共用进程内队列、项目源记录和索引批次。旧页面向 `/api/schedule-dashboard` 写 HW 日期会被拒绝并要求刷新；元数据及其他域保持原保存方式。
- HW Status、HW 比较视图和 All project schedules 读取 Main 的节点名称、顺序、日期和稳定 ID；重复标签或重排不会混写。旧概览使用唯一业务阶段的日期投影，不将不明确的自定义节点按列位置跨项目配对。
- `scripts/migrate-hw-main.mjs` 默认只读；`--apply --release-dir=<已验证兼容版本目录>` 要求线上 100% 流量已运行当前统一后端，随后备份旧 HW 和 projectDB 相关表，复核源快照并写入项目排期与派生索引，最后回读验证。不会改写旧 HW 日期作为第二个持续同步的来源。首次迁入记录 `settings.hwMainImportedVersion=1`，后续运行不再补入旧日期，避免恢复用户主动清空或移除的节点。
- 测试包含：HW 保存后 Generator 读回、Generator 保存后 HW 投影、过期保存与并发冲突、初次 HW 保存、权限及来源校验、空日期、阶段增删重排、非 Main 日期保护、Parker 冲突优先规则及迁移幂等。浏览器安全策略阻止了本地页面预览，实际截图尚未完成；不能将测试或预演表述为生产迁移完成。

以下保留设计与原始冲突证据；采用规则以上述用户决定为准。

## 一份项目排期，三个页面

一个项目只有一个排期记录，保存在 projectDB 的 Schedule overview 项目记录中。Main 同时是 HW Status 的日期来源；Schedule milestones 继续作为自动生成的查询索引，不成为第二份可独立编辑的日期表。

| 页面 | 数据及编辑范围 |
| --- | --- |
| HW Status | 以表格展示 Main 的 POR / CWV；只能修改权限允许的 Main 日期 |
| Schedule Generator | 展示、编辑同一项目的全部 timelines |
| Schedule overview | 只读展示相同完整排期；Edit 进入锁定项目的 Generator |

点击 Edit 只是打开编辑状态；点击 Save 才提交。两边共用项目版本检查，其他页面刷新后读取新版本。正在编辑旧版本的窗口提示冲突，不能静默覆盖。HW Status 多格修改需要一次项目级提交，替换目前逐格独立保存的方式。

## 动态阶段与表头

HW Status 的表头由该项目 Main 的节点及顺序生成，不继续固定列数。用稳定节点 ID 和标准阶段含义对应数据，不能依赖列位置或可修改的名称。改名、重排不会让日期写入其他节点。POR / CWV 分别保存；空白 CWV 不自动填入 POR。

PCL/ID Fix 已拆成两个同日节点；PEL Exit 统一为 PEL；OK2P、OK2R、OK2S 对应 OK2Pilot、OK2Ramp、OK2Ship。DVT1A、DVT1B 等保留独立含义，不能归并到 DVT1。

Main 标准名单已补入 DVT Exit、PVT Exit、POR。同步实施时，CF、LE、TA 应作为正式 Main 阶段加入标准目录，承接旧 HW 日期，不另建一份仅供 HW 使用的日期来源。Merlin26 的 DVT 仍未明确具体阶段，保留原名。

Owner、Status、Phase 保留为项目元数据；Heatmap、Issues、SW、Camera 不属于这次 Main 日期合并范围。HW 日期修改保留其他 timelines、颜色、备注和连接。

## 现有项目迁移

实表核对：HW Schedule 有 86 个项目，其中 83 个有日期，均能在 Roadmap 匹配。Schedule overview 目前只有 Parker_27，因此另有 82 个有日期的项目待建立 Main 排期。

迁移流程：备份 → 逐项目预览 → 确认冲突 → 复核原始版本 → 写入排期及索引 → 回读核对。仅导入已有 POR / CWV，不补造其他 timeline 或实际日期。没有日期的项目保持空白。

Parker 已有完整排期，仅合并 Main。统一保存启用后，旧 HW 日期列保留为备份，不持续进行两个不同数据库之间的双写，以免只成功一边。

## Parker 日期差异：已确认使用 Main 日期

名称标准化后，ID Fix 可以独立对应 HW 表，因此在原有 11 项之外识别出 2 项差异，共 13 个日期单元格。2026-10-25 正式迁移全部采用 Main 一列的值。旧 HW 原表保留历史值，当前 HW 页面从 Main 读取，不再从旧列读取日期。

| 序号 | 阶段 | 类型 | HW Status | Main | 采用值 |
| --- | --- | --- | --- | --- | --- |
| 1 | ID Fix | POR | 2025-12-22 | 2025-12-24 | 使用 Main 日期 |
| 2 | ID Fix | CWV | 2025-12-22 | 2025-12-24 | 使用 Main 日期 |
| 3 | PEL | POR | 2026-02-25 | 2026-02-24 | 使用 Main 日期 |
| 4 | PEL | CWV | 2026-03-18 | 2026-02-24 | 使用 Main 日期 |
| 5 | EVB | CWV | 2026-03-22 | 2026-03-18 | 使用 Main 日期 |
| 6 | EVT | POR | 2026-04-15 | 2026-04-14 | 使用 Main 日期 |
| 7 | EVT | CWV | 2026-04-17 | 2026-04-14 | 使用 Main 日期 |
| 8 | PVT | POR | 2026-08-24 | 2026-08-23 | 使用 Main 日期 |
| 9 | PVT Exit | POR | 2026-09-20 | 2026-09-29 | 使用 Main 日期 |
| 10 | OK2Pilot | POR | 2026-09-21 | 2026-10-09 | 使用 Main 日期 |
| 11 | OK2Pilot | CWV | 2026-10-09 | 2026-10-06 | 使用 Main 日期 |
| 12 | OK2Ramp | POR | 2026-10-12 | 2026-10-26 | 使用 Main 日期 |
| 13 | OK2Ship | POR | 2026-11-23 | 2026-11-27 | 使用 Main 日期 |

Parker 的 CF / LE / TA POR 分别为 2026-10-23、2026-11-05、2026-11-06，CWV 为空，迁移预览会保留。

本轮直接更新的原始记录：Time Plan Template、Parker_27、parker next main display、Merlin26（仅明确名称别名）。Parker 版本 3 → 4，Time Plan Template 版本 59 → 60。修改前已创建隐藏备份，并完成源记录和索引回读核对。未覆盖 HW 日期。Today、Timeline 对齐和 Main 标准目录的界面更新已部署到 Cloud Run；双向同步尚未启用。
