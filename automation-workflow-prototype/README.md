# PDC Automation Workspace

本地工作流与甘特计划页面，连接 D team → Automation Plan。

## 运行

在此目录执行 `node server.mjs`，打开 http://localhost:8766/ 。
服务只绑定本机回环地址。凭据由已有 PDC 项目的服务端配置读取；前端不接收服务账号密钥。

## 编辑与保存

右上角「编辑计划」支持工作流和一层子任务；可修改名称、日期、进度、负责人、备注。保存前校验数据和表格版本，写入后重新读取确认。草稿取消后不会写入表格。空表时显示明确标注的示例预览；「使用当前示例作为草稿」后仍需点击保存才会写入。

Google Sheets 前八列为 ID、Parent ID、Task、Start Date、End Date、Progress、Owner、Notes。日期保存为日期数值，进度保存为百分比数值。其他列不参与更新。请保留列头和唯一标识。

## 验证

`node --test plan-store.test.mjs`

生产部署需要接入 PDC 的登录和编辑权限；当前为仅本机访问的开发预览。

## 挂载到 PDC

当前独立预览的顶部栏按 `TopNav.tsx` 的样式和交互实现，菜单直接读取 PDC 的 `NAV_GROUPS`，主站链接使用已有 `AUTH_URL`。当前主站为 localhost:3000，需启动主站后才能访问其他模块。正式挂载时由 PDC 根布局提供唯一的 `TopNav`，移除本预览的 `navigation.js`、`navigation.css`、顶部栏与抽屉标记，并在主站导航中注册自动化模块。


## 工具陈列窗与计划关系

上半部为可搜索的工具目录，按分类和 Stage 组合筛选。工具卡片打开介绍详情，View plan 将下半部总甘特图切换到关联工作流；Show all 恢复全部计划。卡片筛选与甘特筛选相互独立。一个工具可关联多个主工作流，甘特图同时显示它们的子任务。

Add tool 录入封面、名称、简述、完整介绍、分类、状态、负责人、标签和访问地址。保存至 D team 的 Automation Tools 工作表，使用唯一 ID 关联 Automation Plan。现有计划列结构不变。工具详情中的 Edit tool 可维护信息。暂无计划时，先使用 Edit plan 新建工作流，再从工具编辑窗口或甘特筛选旁的 Link workstreams 关联。

工具目录为空时展示明确标注的演示集合，示例不自动写入表格。Use as a draft 会复制为新草稿，保存后才成为正式工具；正式工具集合不混入演示记录。工具文字和链接保存在 Google Sheets，上传的封面保存在本机 .uploads/，通过 /covers/ 提供；挂载主系统时需要迁移封面存储及路径。也可直接使用已有图片 URL。支持 PNG/JPEG/WebP，单张上限 4 MB。封面上传仅在保存时发生。

动效库为本地 vendored GSAP 3.13.0 与 ScrollTrigger 3.13.0。卡片采用代码生成的默认封面，上传图片后替换。页面保留呼吸动效、悬浮反馈和进入甘特章节的滚动转场，并遵循系统 reduced-motion 偏好。

运行工具与计划检查：`node --test plan-store.test.mjs tool-store.test.mjs`。Google Sheets 集成检查使用临时工作表验证保存、重新读取、更新与旧版本冲突，完成后删除临时表。不要把真实业务数据写成测试夹具。

## 分类与统一编辑入口

分类区域右下角 Edit 菜单包含 Categories 和 Delivery plan。入口和两项保存接口均由服务端复用 PDC `/api/me` 的 `canAdmin` 本人权限校验；当前 PDC 仅授权代码所有者账号，不以普通 admin/super_admin 角色代替。未登录、其他账号或权限服务不可用时均拒绝保存。独立本机预览需同时启动 localhost:3000 主站并在同一浏览器登录；跨域部署不能直接共享登录 Cookie，正式挂载应在 PDC 同源路由内使用 `requireAdministrationOwner()`。

分类列表保存在 D team 的 Automation Categories 工作表（首次保存创建，列头 Category）。支持新增、重命名、移除未使用分类，保留固定 All tools。重命名会与 Automation Tools 对应 Category 单元格在同一次 Sheets 批量更新中保存；已有工具使用的分类需先迁移工具再删除。集合版本同时包含分类和工具内容，防止当前服务内的过期草稿覆盖。直接在 Sheets 或其他服务修改不具备跨服务事务锁，保存后会重新读取校验。

运行 `node --test plan-store.test.mjs tool-store.test.mjs category-store.test.mjs` 验证权限拒绝、分类迁移、持久化及冲突处理。
