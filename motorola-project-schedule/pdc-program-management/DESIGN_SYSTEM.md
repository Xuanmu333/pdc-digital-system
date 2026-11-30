# PDC Program Management 基础设计规范

本文件是整个 PDC Program Management 的默认设计约束，适用于新页面、新功能、弹窗及现有页面改造。不能因为功能实现方便而退回浏览器默认控件。

## 视觉基调

- Apple 风格：低调、克制、清晰、有层次。以白色、雾灰和石墨色为基础，不使用彩虹式分类配色。
- 颜色用于明确的状态或用户设置的节点强调；选中状态优先用字重、勾选和浅灰底体现。
- 控件使用系统字体、统一间距和 10–12px 圆角；浮层使用 14–16px 圆角、近白材质和柔和阴影。
- 普通控件禁止黑色硬边框、粗描边、浏览器默认黑色焦点框。正常边界为极浅分隔线，键盘焦点使用清晰但克制的蓝灰色光晕。
- 图标按钮的悬停和键盘聚焦提示统一使用 `apple-tooltip-trigger`：近白背景、浅色细边和柔和阴影；禁止使用会显示黑色系统边框的原生 `title` 提示。按钮保留准确的 `aria-label`，提示文案在鼠标和键盘下保持一致。
- 此规则同样适用于所有业务图表、Milestone、连接手柄、日期刻度、Timeline 标签和只读预览，不能只覆盖工具栏按钮。禁止用 SVG `<title>` 或 HTML `title` 属性实现悬停提示，浏览器原生提示无法通过页面 CSS 改成 Apple 风格。
- 图表详情提示复用 `ApplePopover` 的 `role="tooltip"` 和 `.apple-tooltip`：近白材质、14px 圆角、柔和阴影、无硬边框。保留节点全名、完整日期和备注，支持键盘聚焦、Esc 关闭、鼠标移入提示继续阅读；拖拽时关闭，不遮挡连接操作。提示必须避开视口边缘及滚动容器裁切，并通过 `aria-describedby` 关联触发节点。
- Schedule Generator 的模板生成模式不显示 Milestone 的 POR／CWV 详情悬浮提示；Schedule overview 及由其进入的项目编辑保留该提示。模板日期可选择 POR、CWV 或 POR / CWV，同时查看时每条时间线分为 POR、CWV 两行，按真实日期对齐；同一行相邻日期无论远近都用水平直线连接，连线绘制在节点后方，CWV 保留提前／落后差值。所有排期 Gap 按 CWV 减 POR 的日历天数显示：延期为正（如 +3，红色），提前为负（如 -3，绿色），同日为 0，缺少任一日期则无偏差值。POR / CWV 仅供对比参考，点击 Save 时使用英文圆角弹窗说明无法保存，必须改选 POR 或 CWV；禁止发送保存请求。
- Product Status 的 Schedule overview 与 Schedule Generator 的 POR / CWV 对比共用双行布局（上方 POR，下方 CWV）；各行仅展示已填写的日期，未填写的日期不从另一行补齐。
- Save 等主操作使用石墨色实心按钮、白色文字；次级操作使用浅灰背景，不用一排黑框按钮。
- 所有业务页面右下角的 Edit／Details 浮动操作统一使用 `.workspace-floating-actions`：相对浏览器视口固定，右侧和底部均为 28px，主按钮高 48px。不得相对表格、图表或滚动容器单独定位，也不另设移动端位置；嵌套容器会裁切或改变固定定位参照时，通过 portal 挂到 `document.body`。切换 Tab 或滚动内容不能改变操作按钮的位置。Schedule overview 的底部视图工具栏与 Edit 共用此底部基线，桌面高度同为 48px，不得跟随内部甘特图容器定位。

## 共用控件（必须复用）

| 场景 | 组件 |
| --- | --- |
| 单选下拉 | `src/components/AppleSelect.tsx` |
| 多选下拉 | `src/components/AppleMultiSelect.tsx` |
| 日期选择（包括 Start date、Holiday、Milestone） | `src/components/AppleDatePicker.tsx` |
| 操作菜单、设置浮层和嵌套弹层 | `src/components/ApplePopover.tsx` |
| 图表、Milestone 详情悬停提示 | `ApplePopover role="tooltip"` + `.apple-tooltip` |
| Status 的段落富文本、局部字体样式与列表 | `src/components/IssueEditor.tsx` |

- 禁止在业务 React 页面中直接使用可见的 `<select>`、原生日期/月/周输入控件。只修改外框 CSS 不能统一展开后的系统菜单，必须使用上述组件。
- 共用视觉样式位于 `src/app/globals.css` 的 Apple controls 区块；页面只调整尺寸和布局，不另造一套控件风格。
- 下拉展开后也必须符合规范：浅灰悬停、勾选反馈、柔和浮层、足够点击面积，禁止浏览器原生蓝条/黑框菜单。
- 浮层定位在视口内，并避开滚动容器裁切；放在弹窗中也必须可用。嵌套日历操作不能意外关闭父级设置面板。
- 日期支持日历选择和 YYYY-MM-DD 直接输入；选中值必须传回业务逻辑和表单，不得只更新显示文本。
- Schedule Generator 的 Start date、阶段编辑中的 POR date 和 CWV date 使用仅日历模式：不显示底部手动日期输入框和 Apply 按钮，点击日历日期立即生效；保留 Today。
- 搜索型项目选择器保持现有 Roadmap 匹配逻辑；空查询不展开全部项目，其结果浮层遵循相同材质和选中风格。
- HW、SW、Camera Status 的文本框正文固定为 11pt。每段均使用项目符号，最多三级：黑色实心圆、空心圆、黑色方块。不提供字号设置或编号列表；粘贴、保存和只读显示遵循同一规则。颜色、加粗、链接仍作用于选区或之后输入的文字，不改变整个文本框。标题和整体风险等级保持 12pt 加粗。

## 交互与可访问性

- 支持键盘上下键、Enter、Esc、合理的 Tab 顺序及焦点返回。选择器有可识别名称、展开状态和选中状态。
- 禁用状态不可操作；操作菜单内的按钮不得误提交所在表单。
- 动效克制，不用无意义弹跳。尊重 reduced-motion、reduced-transparency 和高对比度偏好。
- 新的共用能力优先补充现有组件，不复制到各业务页面。
- 业务数据表以 Key Project Events → Table 为标准：每页最多 50 条主记录；展开行展示详情，不额外占用记录名额。筛选后从第一页开始。
- 表头固定在表格滚动区顶部，使用不透明背景。底部分页栏放在滚动区外，固定在表格面板底部并水平居中；滚动、展开记录或切到不足 50 条的末页时，两者位置均不移动。
- 多页时复用 `TablePagination` 的 compact 样式：`Previous   1 / 2   Next`。首末页禁用对应方向；可用按钮悬停显示手形，禁用按钮变淡。仅一页或无结果时不显示翻页栏；无法预知总页数时只显示当前页码，不为此额外读取整表。

## 交付检查（必须执行）

1. 检查控件关闭和展开两种状态，包括页面顶部、侧栏和弹窗中的状态。
2. 验证鼠标选择、键盘选择、Esc、外部点击、禁用状态和表单实际提交值。
3. 验证日期输入及业务预览，确保样式改动不改变排期、权限或保存语义。
4. 运行 ESLint、设计控件检查和构建。`eslint.config.mjs` 禁止新增原生选择/日期控件及 SVG 原生提示，`tests/apple-controls.test.mjs` 检查当前源代码及规则，包含甘特图的 SVG `<title>` 和 HTML `title` 回归检查。
5. 必须提供实际页面截图；仅凭组件名称或关闭状态不能声称已落实 Apple 风格。

历史兼容目录 `public/schedule-generate/` 不是新页面实现入口，不得再作为业务 UI 的复制来源。当前业务入口使用 React 共用组件。
