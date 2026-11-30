<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## 页面布局默认规则

新建或改造业务页面时，默认沿用 Schedule 的页面框架（参见 `src/app/schedule/page.tsx`）：

- 导航栏下方的页面区域占满剩余视口高度；页面外层不产生纵向滚动条。
- 主内容是一个与浏览器边缘保持 Schedule 相同间距的大圆角矩形容器。容器顶部（包括标题、Tab 等页面导航）保持固定，不随内容滚动。
- 内容只在该圆角容器内部纵向滚动。表格需要横向滚动时，把横向滚动限制在表格自身的区域，不放到页面最外层。
- 实现时保持外层和容器 `overflow-hidden`，滚动内容区使用 `min-h-0 flex-1 overflow-y-auto`；以 Schedule 的实际布局尺寸和样式为准，不在各页面另造一套外壳。

除非用户明确要求不同布局，否则以上规则适用于后续所有业务页面；登录页、弹窗等非业务页面不强制套用。

## 基础设计规范（强制）

实现或修改任何 PDC 业务页面前，必须阅读并遵守 [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)。Apple 风格是全项目默认要求，不能等用户再次提醒。

- 单选、多选、日期和操作浮层必须复用 `AppleSelect`、`AppleMultiSelect`、`AppleDatePicker`、`ApplePopover`。
- 禁止直接引入可见原生 `<select>` 或 `input type="date|datetime-local|month|week"`；给原生控件加圆角 CSS 不代表其展开菜单符合规范。
- 不使用黑色硬边框、浏览器默认黑色焦点框或原生系统下拉菜单。控件的展开状态、嵌套弹窗、键盘交互及提交值必须实际验证。
- 悬停提示也遵守此规则，包括 Milestone、SVG 图表、连接手柄和只读预览；禁止使用 SVG `<title>` 或 HTML `title` 制作系统提示。图表提示复用 `ApplePopover role="tooltip"` + `.apple-tooltip`，工具栏提示使用 `apple-tooltip-trigger`；必须验证展开后的提示无黑色硬边框。
- 修改完成后执行 ESLint、`node --experimental-strip-types --test tests/apple-controls.test.mjs` 和项目构建，并检查真实页面截图。
