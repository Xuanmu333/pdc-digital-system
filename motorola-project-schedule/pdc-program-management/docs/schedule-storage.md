# Schedule Generator 存储规范

## 2026-10-23 共享模板兼容迁移

业务规则已调整：模板是系统共享资源，不再以创建者邮箱限制可见性或修改。API 仍校验登录、页面访问及编辑权限；项目 Save 仍由现有 Schedule / Generator 权限控制。引用模板后修改并保存，只写目标项目，不修改模板来源。

2026-10-25 已上线兼容版本并完成实际删列，六份旧模板的原始 JSON、ID、名称、版本、更新时间以及现有节点关联键均保持不变。同期 HW 合并新增 82 份项目排期、更新 Parker，现有项目排期共 83 份；两项迁移分别备份并回读验证，不再仅为预演状态。

- `ganttData` 从 16 列改为 14 列：删除 `user_id`、`user_permission`，保留 `project_id`、`project_name`、`project_version`、`updated_at` 和十个 `gantt_json_*` 分片。
- `Schedule records` 从 14 列改为 13 列：删除 `owner_id`，索引版本升为 3。新增记录的 `record_key` 由 source_sheet + schedule_id 生成；已有记录保留原有不透明键，防止既有节点及 HW 映射断开。键不再承担授权功能。
- 兼容读取旧 6 列、旧 16 列和新 14 列模板。旧客户端传入的 owner 参数继续接收但不参与权限或定位；模板目录不再输出所有者信息。旧 6 列需先迁移后保存，避免丢失版本检查。
- 已发布项目仍保存到 `Schedule overview`，其内部系统标识不是个人所有者，本次不改变该源表。HW Schedule 日期与首次冲突处理不在本次迁移范围。
- 模板 ID 必须全表唯一；发生歧义、未知字段、损坏 JSON 或无效日期时停止迁移，不自动合并或删除记录。保存继续检查版本，防止过期草稿覆盖更新内容。

切换顺序：验证并部署兼容版本至 100% 流量 → 再次核对源数据 → 在同一批处理中创建四张隐藏备份、删除模板所有权列并重建索引 → 回读验证源 JSON、项目排期、备份、版本和索引。删除字段前必须确认全部生产流量已使用兼容版本；不能恢复不支持新结构的旧应用而不同时恢复表结构。

维护入口：`scripts/migrate-shared-templates.mjs` 默认只读预演。实际执行需 `--apply --release-dir=<已验证兼容版本证据目录>`；工具核对部署代码校验值、镜像摘要、线上修订及流量后才写入。含原数据的本地备份仅存于私有临时目录，不加入仓库或输出个人邮箱。

以下日期章节保留历史审查过程；涉及个人所有权及旧索引列数的描述由本节取代。

## 2026-10-23 ganttData 字段复核与空列清理（迁移前历史）

实表仍有 6 份旧模板、4 个不同的所有者，3 份记录填写了共享权限。From template 仍从这里加载旧模板；已保存的项目则从 Schedule overview 读取最新排期。ganttData 不能整体删除。

| 字段 | 当前用途 | 处理 |
| --- | --- | --- |
| user_id | 模板所有者；参与记录标识、可见性、加载与修改权限判断 | 保留，不能当作无用的登录记录删除 |
| project_id | 稳定的排期记录 ID | 保留 |
| project_name | 模板名称及目录显示 | 保留 |
| project_version | 防止旧版本保存覆盖新版本 | 保留 |
| updated_at | 更新时间、排序与历史重复记录选择 | 保留 |
| gantt_json_1 | 六份旧模板的完整图形数据目前均存于第一片 | 保留 |
| gantt_json_2 至 gantt_json_10 | 较大排期的预留分片，每片最多 45,000 个字符；当前固定存储协议共用十片布局 | 保留，暂时为空不代表无用 |
| user_permission | 原有逐模板共享和读写权限 | 保留 |

当前旧模板的 JSON 长度为 818 至 25,034 字符，所以第二至第十片为空；Schedule overview 中的 Parker 已有 51,322 字符，使用两片。两张源表使用同一分片存储协议。

本次仅清理 Q 至 AK 的 21 个空白尾列，将 ganttData 的物理列数从 37 缩至 16。清理前确认尾列无内容、公式、备注、数据验证及命名区域依赖，整个数据库内无引用 ganttData 的公式。原表已复制到隐藏备份 `Backup ganttData columns 20261023075149658`。

清理后回读确认 A 至 P 的全部值不变、备份内容完整、Schedule overview 不变；未删除任何正式字段、模板记录、权限或日期。后续若改变模板权限模型或分片布局，必须先修改应用读写协议并进行兼容迁移，不能直接在生产表中删列。

## 2026-10-22 审查结果

projectDB 是数据库文件，原有实际工作表是 `ganttData`。现场共有 8 份模板、99 条 timeline、569 个 milestone；没有 `Schedule overview` 工作表，发布记录在首次 Save 时创建。

旧结构的 JSON 分片有必要保留：它能完整保存依赖箭头、假期、节点样式以及旧工具的扩展字段，单个单元格也有长度限制。但它不适合直接查询和关联 HW Schedule，因此增加结构化索引，原始 JSON 仍是图形的事实来源。

现场已创建以下三个表，并创建一份隐藏的原表备份。迁移前后 `ganttData` 所有单元格值完全一致，包含权限、版本号和 JSON 原文。

## Schedule records：一份排期一条记录

| 字段 | 含义 |
| --- | --- |
| record_key | 不透明稳定键；新增记录使用 source_sheet + schedule_id 的 SHA-256，旧键保留；不参与授权 |
| source_sheet | ganttData 或 Schedule overview |
| schedule_id | 原始记录 ID；不得使用名称替代主键 |
| schedule_name | 显示名称 |
| roadmap_project | 用户明确选择的 Roadmap 项目名；模板不猜测项目归属 |
| record_type | template 或 overview，模板不得直接回写 HW Schedule |
| date_basis | POR 或 CWV，定义旧 date 字段的含义 |
| schema_version | 共享模板索引版本 3；与编辑器 generator.version 不同 |
| revision | 原记录 project_version，用于并发和新旧版本识别 |
| updated_at | 原记录更新时间 |
| source_sha256 | 原记录实际源表字段的校验值，用于发现索引过期 |
| timeline_count / milestone_count | 完整记录数量，包括隐藏节点和空日期节点 |

Parker_CWV 的日期经用户明确确认是实际日期，因此该记录的 date_basis 为 CWV。其余现有记录按当前业务约定为 POR。修改 date_basis 后必须重建索引；JSON 的 settings.dateBasis 若存在则优先。加载模板时将分类写入返回的 settings.dateBasis，供编辑器识别旧日期含义，不修改原模板 JSON。编辑器读取后统一为单项目双日期：内存中的 date 表示 POR，cwvDate 表示 CWV；保存时同时写出 porDate、cwvDate，并将 settings.dateBasis 设为 POR（date 是 porDate 的兼容别名）。旧 CWV 日期只进入 cwvDate，POR 留空，不能互相自动补齐。

## Schedule milestones：一个节点一条记录

| 字段 | 含义 |
| --- | --- |
| record_key | 关联 Schedule records |
| timeline_id / timeline_name | 稳定 ID 和显示名称 |
| timeline_role | main 或 custom；唯一 isMain 或 Main 名称候选可识别为 main，多候选不自动选择 |
| timeline_order | 原数组顺序，从 0 开始，不能按日期排序替代 |
| milestone_id / milestone_order | 节点 ID 与原数组顺序；唯一键为 record_key + milestone_id |
| milestone_name | 用户显示名称 |
| hw_milestone_code | 可选的旧 HW 节点映射；不是新表头的主键，也不限制自定义 Main 节点 |
| legacy_date | 原 date，保留来源日期以便核对 |
| por_date | POR 计划日期，ISO YYYY-MM-DD 文本，未知留空 |
| cwv_date | CWV 实际日期，同样使用 ISO 日期，未知留空；不得用 POR 自动填充 |
| visible / color / notes | 显示状态、颜色、备注；其他图形细节保留在原 JSON |

索引的日期和样式由 JSON 生成，不直接手工编辑。当前编辑器 date 字段保持兼容；可显式保存 porDate、cwvDate，二者分别投影到 por_date、cwv_date。没有真实实际日期就留空，不通过依赖、offset 或计划日期推算实际日期。

## HW milestone mapping：兼容旧 HW 数据

字段为 alias、hw_milestone_code、por_field、cwv_field。标准节点来自系统已有 `HW_MILESTONES`，对应当前 HW Schedule 的 17 个 POR 字段及 17 个 CWV 字段，迁移前已现场验证表头一致。

首次严格匹配忽略大小写及多余空格。PEL 对应 PEL Exit；OK2Pilot/OK2P 对应 Pilot；OK2Ramp/OK2R 对应 Ramp；OK2S 对应 OK2Ship。不会把 POR、TR/POR、PCL/ID Fix、DVT、DVT1A/B、DVT2A/B、PVT2 自动归并到某个标准节点。Kickoff、Labor day 暂无 HW 标准字段，仍完整保留。新增别名不能同时指向不同节点。后续按 record_key + milestone_id 保留既有标准标识，修改节点显示名称不会丢失关联；JSON 可用 hwMilestoneCode 显式设置标准标识，null 表示取消关联。

## 保存、验证及后续打通

应用代码在成功保存、重命名或删除时，将原 JSON 与两个索引放入同一次 Google Sheets batchUpdate；失败或版本冲突不提交。原表未知列布局拒绝读写；同名但不同 ID 不合并或删除。

此次只整理数据库和本地代码，没有部署 Cloud Run。当前云端旧代码或原 Apps Script 仍只写原表，可能让索引过期。因此上线新代码前，索引应作为此次审查快照；未来任何同步都必须先核对 source_sha256/revision，不得读取过期索引直接覆盖 HW 日期。直接修改原表也需重建索引。

未来新数据的关联条件为：已发布的 overview + 明确 roadmap_project + 唯一 Main + milestone_id。每个项目按自身 Main 的 milestone_name 和 milestone_order 生成表头，不要求 hw_milestone_code。项目名称目前仍是系统现有的 Roadmap 关联方式，Roadmap 尚无不可变项目 ID，项目改名必须显式迁移关联。只有导入旧 HW 宽表日期时才使用旧映射；相同标准节点出现多次时停止该项导入，不取最早/最晚日期猜测。

HW Schedule 的 POR、CWV 必须分别关联 por_date、cwv_date；未确认的数据不清空对方已有日期。同步方向、冲突处理和现有 HW 日期来源需要在真正启用同步时明确。本次没有修改任何 HW Schedule 日期，也没有合并 Parker_POR 与 Parker_CWV 两份记录。

## 项目表头变化与 Project Status

1. 表头属于每个项目。A 项目可以使用 DVT1A/DVT1B，B 项目可以使用 DVT1，不为所有项目改写一套全局表头。
2. 存储继续使用一节点一行的结构，显示时转成 POR/CWV/Gap 三行；不能把新节点追加为整个数据库的物理列。现有字段已包含所需 ID、名称、顺序、日期，无须再次增减数据库列。
3. 节点主键为 record_key + milestone_id。改名只改标签；排序只改 milestone_order；同名节点仍按 ID 区分；增删节点只影响当前项目。名称、数组下标、日期、hw_milestone_code 均不作为动态字段主键。
4. 新建节点的 CWV 留空；排序和改名不得清空既有 CWV。Status、Phase、Owner 属于项目元数据，与自定义节点名称分开处理。
5. 不同项目的比较视图不能按列序号或项目内节点 ID 对齐。需要明确的共享业务标识才能跨项目比较；旧标准映射只提供可选的历史关联，自定义节点完整保留。
6. 迁移程序不再要求所有旧 HW 列都存在。旧 HW 宽表读写保留实际表头及顺序；存在重复列、缺少 Project 主键或有数据但无表头时停止处理，不把旧的固定 17 个节点表头覆盖回去。

当前 Project Status 的 HW 表格、编辑接口和部分概览/比较视图仍使用固定节点列表；这里完成了数据契约、回归验证和防错列保护，尚未接通动态项目字段。正式联动时必须同时调整这些消费者，编辑请求应传项目、milestone_id 和 POR/CWV 维度，不能把显示名称作为可写列地址。已有项目在明确启用 Main 数据源前继续使用旧数据；已接通但 Main 为空的项目应显示空排期，不回退显示旧日期。

## From template：项目最新排期作为只读来源

- 每个项目保存 Schedule overview 后，自动出现在 From template 中，不需要另存一份模板 JSON。项目更新保存后，其模板入口仍指向该项目，再次选择时读取最新保存版本。
- 下拉目录在展开和 Save 成功后刷新；加载具体项目时不复用目录版本的内容快照。未保存的编辑不属于共享模板数据。尚未保存排期的 Roadmap 项目没有可加载内容，保存排期后自动加入。
- 原 ganttData 模板统一遵守系统页面权限。同名项目已有已发布排期时，列表优先显示项目最新排期，避免选到旧副本；读取项目排期仍要求 Schedule 和 Generator 访问权限。
- 加载来源 A 时先深拷贝为独立草稿，将 settings.roadmapProject 设置为当前目标 B。模板日期可选 POR 或 CWV，所选日期成为 B 的 POR 计划基线；B 的 CWV 留空，不复制 A 的实际完成记录。所选日期缺失的节点保持未填写，整个来源没有该类日期时明确报错，不用另一类日期补齐。修改、撤销、预览和 Save 均不写来源 A；Save 仍仅写 B 的 Schedule overview 并检查 B 的版本，不能使用来源 A 的版本替代目标版本。
- 模板模式修改 Start date 或拖动 Main 最早日期的节点（包括同日合并显示的任一阶段），都会按阶段相对起点的 lead time 移动整份排期，包括其他 timeline；计算沿用启用的假期日历，不要求来源已保存依赖箭头。
- 模板模式只显示一条计划主线，节点编辑使用单一日期，不显示 Today 按钮或日期线。通过 Schedule overview → Edit 进入时仍编辑原项目的 POR／CWV 和 Gap，保留 Today；Project 与 From template 锁定。
- A 更新后，后来加载的模板包含新数据；已复制并保存的 B 不随 A 自动变化，也不覆盖用户正在编辑的草稿。B 保存后也成为自己的最新模板入口。
- 模板模式下来源项目与目标项目必须不同，页面与保存接口共同拒绝 A → A；要修改 A 本身，通过 A 的 Schedule overview → Edit 进入。旧 ganttData 与目标项目的存储分开，因此同名旧模板不会被目标 Save 改写。
- 模板加载和目录读取均为只读。源数据不变，不新增重复模板存储，也不改变既有项目权限或部署状态。

## 维护和回滚

在项目目录使用已配置的服务账号环境运行：

```sh
node --env-file=.env.local --experimental-strip-types scripts/migrate-schedule-storage.mjs
```

默认只审查。加 `--apply` 才写入，先复制现有相关表作为隐藏备份，然后重建索引并回读验证。首次已确认的 CWV 分类通过 `--cwv-template=Parker_CWV` 设置，后续按稳定 record_key 保留分类，不再依赖名称。不要使用未经确认的名字批量推断实际日期。

回滚索引可恢复对应隐藏备份；原始 ganttData 未被此次迁移更改。禁止自动删除原表或覆盖 HW Schedule。当前进程内队列仍要求 Cloud Run 单实例；增加实例前需要共享锁或具备事务能力的存储。


## One project, one POR / CWV / Gap view (2026-10-23)

- Each Roadmap project keeps one Schedule overview record, revision and set of milestone IDs. POR and CWV remain independent date fields; the existing por_date and cwv_date index columns are reused. There are no date-mode buttons or separate project copies.
- The chart uses the POR connection network. Solid POR nodes stay on the timeline. A different recorded CWV is a hollow node above it, joined by an orthogonal bracket with rounded corners. Equal dates show only the solid POR node. Missing actual dates never produce a duplicate actual point or a fabricated gap. Actual-only legacy points remain hollow without an invented POR date.
- Gap = POR minus CWV in calendar days: early is a green positive integer, late is a red negative integer. Equal dates have no chart Gap label. Offset days remains the interval between different milestones and continues to honor the configured holiday rules.
- Selecting a milestone in Generator opens one editor containing both POR and CWV dates. POR propagation, Start date shifts and holiday recalculation preserve actual dates. Recording, clearing or undoing CWV changes only that milestone's actual date. Both are saved together using the existing revision protocol.
- Schedule overview uses the same chart as a read-only view, with no date-mode buttons. Its Edit action opens the original project in Generator with Project locked. SVG/PNG export includes the visible date pairs, integer gaps and orthogonal brackets.


## Parker legacy records consolidated into Parker_27 (2026-10-23)

- At the user's explicit request, Parker_POR revision 2 and Parker_CWV revision 83 were merged into the existing Roadmap project Parker_27, using one published Schedule overview record (revision 1). No HW Schedule dates were changed.
- Source milestone IDs and timeline IDs aligned 184 shared nodes. The POR names/order and scheduling constraints were retained; the two renamed CWV labels were preserved as legacyCwvName metadata. The JP SKU / JP-Softbank timeline label follows POR and retains its CWV label in metadata. Main was explicitly marked as Main.
- Result: 30 timelines, 205 milestones, 190 POR dates and 199 CWV dates. Six POR-only nodes retain empty CWV. Fifteen CWV-only nodes retain empty POR and no inferred scheduling constraint; their old CWV dependencies remain metadata, not POR rules. Five matched nodes have different dates.
- Before archival, native full-sheet copies were created and hidden in the same atomic Google Sheets batch as the source-row archival, overview creation and structured index rebuild. Backups: Backup Parker 20261023025300703 1; Backup Parker 20261023025300703 2; Backup Parker 20261023025300703 3; Backup Parker 20261023025300703 4. All backup values, unrelated source records, the new overview and derived tables were read back and checked. The two old Parker rows are now archived in the hidden source backup, leaving a single Parker_27 entry in the active template catalog.
- Verified in the real database-backed Generator: Main OK2P has POR 2026-10-09, CWV 2026-10-06 and 3 days early. No synthetic fixture was used for this verification. Online browser access still uses the user's normal Google sign-in; the screenshot was captured locally against the same shared database.

## Standard library and shared domain schedules (2026-10-27, local implementation)

This section supersedes the older fixed-header and HW-only chart rules above. It has not been deployed or used to rewrite production records in this implementation turn.

- One published project JSON/revision now owns Main, SW and Camera. Status domain edits and Generator saves use the same serialized read/version-check/write queue and existing atomic JSON/index batch. Main, SW and Camera remain present; trimming a field archives it, preserving dates and identity. Main CF/LE/TA follow the same library selection in every view rather than being hidden only in Generator.
- The Standard Milestones sheet retains its original three columns and adds `identities_json` on the first library save. Stable IDs and historical aliases connect saved nodes to the library. Renames/order project onto all views at read time. New fields are available for selection, not forced into cropped projects. Retired fields retain dates and can be restored by re-adding their name. Ambiguous aliases are rejected.
- Phone/IoT classification uses the explicit Roadmap family mapping. Watch/Band also accepts legacy Watch/Band names, and Razr accepts the old Razar spelling. Unknown families are not guessed. SW libraries/title follow the mapped category; Phone and IoT fields are not automatically translated into each other.
- SW rows use Optional region (ROW/NA/PRC/JP) plus one or two SW PD locations (NJ/SH/XM). Joint locations are one combination, such as NJ+XM. Duplicate combinations and three-location combinations are rejected. Multiple selected regions create multiple rows using the chosen PD combination. Missing PD in populated historical rows remains unassigned, not guessed; new populated rows require a PD.
- Before the first unified save, legacy SW/Camera POR and CWV are independently merged on read. Conflicting dates or ambiguous row/node mappings block save and are reported. `domainScheduleSchema=1` is saved with the unified JSON, preventing old tables from resurrecting cleared dates. Old wide schedule-date POSTs are rejected; Owner/status/weekly heatmap/issues remain separate and unchanged.
- Status, its comparison dialog, Database Schedule's lazy SW/Camera details, Generator and Schedule overview read the same record. Clean views refresh when reopened; clean Status/Generator/overview views also refresh on focus. Unsaved drafts are never overwritten. Stale revisions return a conflict rather than last-writer-wins. This is shared saved data, not real-time collaborative typing.
- The process-local write queue still requires a single active writer instance. Multiple Cloud Run instances/revisions writing concurrently require a shared transactional lock/storage before enablement. Do not run a local migration writer concurrently with the old deployed application.

### Read-only legacy audit

Run `node --env-file=.env.local --experimental-strip-types scripts/audit-domain-schedules.mjs`. It never writes Sheets and saves a private temporary report without credentials.

The 2026-10-27 audit covered 86 published/legacy projects and found no conflicting overlapping date values. Items requiring user confirmation:

- Santos_26 is IoT but its old SW schedule has Phone-style MS0 Exit, MS1 Exit, DF Start, Feature Lock, SQR4 Exit, Wave1 CF/TA and Wave2 CF/TA. Preserve these records; do not guess IoT equivalents.
- Parker_27 Camera contains Design fix RFQ done, TR and saturn module for bring up outside the standard Camera library. Preserve them pending a mapping decision.
- Zeus_27 ROW/NA and Santos_26 ROW have no SW PD. Leave unassigned until the responsible team is supplied.

No production date, project metadata, library identity or migration marker was written during this audit. Production rollout, first-save imports and visual sign-off remain separate release steps.

### Reviewed legacy exceptions (2026-10-27)

The user confirmed Santos_26 uses the IoT library, Parker_27's three nonstandard Camera fields should be replaced by library fields, and missing values/PD should remain blank. The shared importer now applies these two project-scoped corrections once (`reviewedScheduleCorrection=1`). New fields come from the current stored catalog with null POR/CWV; unmatched old fields retain their dates and graph identities as archived nodes. Existing standard dates and ROW/NA regions remain intact. Read-time correction performs no database write; the normal version-checked project save persists it. Later field trimming is preserved rather than undone on reload. No other project's nonstandard fields are automatically removed.

Deployment completed to `pdc-program-management-domains-20261027132327` (100% traffic), Cloud Build `7d7898e2-6325-435f-a8c8-6d02cd9f232f`. This supersedes the local-only rollout status above. The newer week-selector width patch was retained. All 245 tests and local/cloud builds passed; lint had no errors (four existing Roadmap warnings). Staging and production page/asset/authentication smoke checks passed. Authenticated, read-only production UI checks confirmed Santos's 39 IoT fields with blank dates/PD, Parker's 15 standard Camera fields, and Zeus ROW/NA with unassigned PD. Screenshots are in `design-qa-assets/{santos-iot-live,parker-standard-camera-live,zeus-regions-live}.png`. The 21 unmatched historical date values remain retained. No production test save or bulk Sheets migration was performed; title-config writes were verified with the mocked Sheets regression tests. Private release evidence: `/tmp/pdc-shared-domains-release-j3wM39`.
### HW Schedule configuration (Fields Explain)

| Table / JSON field | Type | Definition |
| --- | --- | --- |
| `timelines[].hwConfiguration` (Schedule overview JSON; unified storage: `timelines.style_json.hwConfiguration`) | Optional text (1–80 characters) | Project-local configuration name, unique within the project without regard to case. The original Main timeline can also have a configuration name; without one it displays Main. Naming it does not change its identity or dates. HW Status and Schedule Generator share the same timeline ID, milestones and independent POR/CWV dates. Project Resource and other single-schedule views continue to read Main. |

