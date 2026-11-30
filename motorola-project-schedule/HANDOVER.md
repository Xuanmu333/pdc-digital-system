# PDC Program Management — 项目交接文档

> 编写日期：2026-08-17 · 交接人：Reasonix（AI 开发助手）
> 面向：后续维护者 / MiniMax Code 等 AI 编码助手

---

## 1. 项目概况

- **项目**：PDC Program Management（PDC 项目管理系统）
- **位置**：`C:\Users\yuanyl10\AppData\Roaming\reasonix\global-workspace\Motorola project schedule\pdc-program-management`
- **GitHub**：`https://github.com/Xuanmu333/motorola-project-schedule.git`（分支 `main`）
- **线上部署**：Google Cloud Run → `https://pdc-program-management-yji4fivn2a-de.a.run.app`
- **技术栈**：Next.js 16（App Router）+ Turbopack + TypeScript + Tailwind；NextAuth v5（Google OAuth，JWT session）；googleapis（Sheets API）；Node 22（部署容器 alpine）

### 页面

| 路由 | 说明 |
|---|---|
| `/` | 307 重定向 → `/pdc-landing.html`（静态首页，`public/`） |
| `/roadmap` | 核心页：Roadmap 甘特/矩阵表（Apple 风格，玻璃胶囊） |
| `/schedule`、`/resource`、`/prototype`、`/fupan`、`/topic-sharing` | 内容页（`src/app/component/ContentPage.tsx` 模板渲染） |
| `/function/*`（ant/audio/bb/me/rf/se）、`/toolbox/*`（big-rule/checklist/guidance/others/process/template）、`/development` | 功能/工具页 |
| `/login` | 登录页（含"审批中"提示，error=AccessDenied 时） |
| `/api/roadmap`、`/api/project-details`、`/api/access-requests`、`/api/auth/*`、`/api/me` | API 路由 |

---

## 2. Google Sheets 数据源

全部数据在 Google Sheets，**以表为唯一事实源**（不是数据库）。

| 表 | Spreadsheet ID | 用途 |
|---|---|---|
| Roadmap + Onepage | `1aggq47JEj3cn0ZoV5x-54Azd6XDVKXeDNtfAspt7urQ` | Roadmap 主表 + 项目详情（Onepage） |
| Schedule | `1S6TstiTcW6zMFT55KShgl162YcpU-XSXEeuF9iNSGUw` | 排期 |
| Access Requests | `1EuEcrWI841JHvrPxWPnUhkguOGZ_xDcuEjaZULgE4Fw` | 权限申请/审批（sheet 名 `Requests`） |
| REFERENCE（对照表） | `1wWlwiTZKV...XocQ`（完整值在 `.env.local`） | 项目元数据对照（回退用） |

### Roadmap 表结构（sheet 名 `Roadmap`）
- 行 1：年份（合并单元格，需前向填充）；行 2：月份（Jan–Dec 英文）
- 行 3+：每个价格一行（A 列 = 价格，如 `1499`），后续列为 项目名（如 `Zeus_27`）
- 列 = 月份（`YYYY-MM`），单元格 = 项目名
- ⚠️ **同一价格可出现多行**（重复数据），读取时**合并**而非覆盖（`readRoadmap`）

### Onepage 表结构（sheet 名 `Onepage`）
- 行 1（或前 5 行内含 "Project" 的行）为表头：`Project, Design Team, Product Family, Network, Dimensions, ... , Colors`（22+ 规格字段）
- 每行一个项目；**B 列 Design Team、C 列 Product Family 驱动筛选器选项**

### Access Requests 表（sheet 名 `Requests`）
- 列：`Timestamp, Name, Email, Department, Reason, Status`
- **Status = `Approved`** → 该邮箱可登录（审批驱动登录）

---

## 3. 核心功能与代码地图

### 3.1 首页（`public/pdc-landing.html`）
- 纯静态 HTML + 3 个内联 script（main / 动态字重 / 导航渲染）
- 登录按钮：POST `/api/auth/signin/google`（NextAuth）+ CSRF
- 登录后显示邮箱按钮（无 Access 入口）；顶部导航 Database/Function/Toolbox（`right:1%`，与 roadmap 一致）

### 3.2 Roadmap 页（`src/app/roadmap/page.tsx`）
- 列等宽 128px：`table-fixed` + `colgroup` + 表格显式总宽 `92 + months.length*128`
- sticky 表头（`top-0 z-40`）；胶囊 `rd-pill`（完整显示项目名，无 ellipsis）
- 右侧 500px 详情卡片：Overview（Design Team/Product Family/SKU 选择器）+ Specifications 22 字段，Edit 保存到 Onepage（`/api/project-details`）
- 编辑模式：右下角悬浮 Edit/Done/Add Price/Add Year；重复价格报错（不能重复添加）
- **筛选器**：Design Team / Product Family 下拉。**选项与匹配都来自 Onepage**（B/C 列）：
  - `filterOptions`（API 返回）优先；失败省略字段 → 客户端回退对照表
  - 项目元数据 `onepageProjects` 优先于对照表 `projects`（`getMeta`）
  - families 合并 `PRODUCT_FAMILY_OPTIONS` 全量（新分类即使表里无数据也显示）
  - designs 过滤已删除选项（如 IoT）
- **颜色**：`FAMILY_COLORS`/`FAMILY_DOT_COLORS`（constants.ts）。IoT/Earbuds/Watch/Tag/Glasses/Accessories/PIN = 浅灰 `#E0E0E0`/`#9E9EA6`；图例硬编码 5 项（不改）

### 3.3 审批登录（严格模式）
- **登录拦截**：`src/auth.ts` signIn callback → `isApprovedUser(email)`（`src/lib/access-approval.ts`）
- **规则**：`EDITOR_EMAILS` 白名单（管理员）豁免；其余需 Access Requests 表 `Status=Approved`；查表失败 → **fail-closed 拒绝**
- 60s 缓存（`readApprovedEmails`）；改 Status 后最多 60s 生效
- 未审批 → 重定向 `/login?error=AccessDenied`（显示"审批中"）
- **编辑权限与登录一致**：`auth-guard.ts` canEdit = `isApprovedUser`
- `/api/access-requests`：公开提交申请（每 IP 每分钟 10 次限流），RAW 模式防公式注入

### 3.4 防缓存（重要）
- `/api/roadmap` 响应头 `Cache-Control: no-store`
- 前端 fetch 均带 `cache: "no-store"`（roadmap/me/project-details）——**必须保留**，否则 Onepage 修改后浏览器缓存旧数据导致筛选/详情不更新

---

## 4. 环境变量（`.env.local`，勿提交）

| 变量 | 说明 |
|---|---|
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google OAuth Client |
| `AUTH_SECRET` | NextAuth 会话密钥（`openssl rand -base64 32`） |
| `ROADMAP_SPREADSHEET_ID` | Roadmap+Onepage 表 |
| `SCHEDULE_SPREADSHEET_ID` | Schedule 表 |
| `ACCESS_REQUESTS_SPREADSHEET_ID` | Access Requests 表 |
| `REFERENCE_SPREADSHEET_ID` | 对照表 |
| `EDITOR_EMAILS` | 管理员邮箱（逗号分隔），**为空时全员需审批（fail-closed）** |

`.env.local.example` 已含全部说明（含 ACCESS_REQUESTS_SPREADSHEET_ID）。

---

## 5. 部署到 Cloud Run（无 gcloud CLI 环境的 REST 流程）

本机 **没有 bash/gcloud/docker**，用 REST API + Python（`google.auth` + `requests`，ADC 凭据）部署：

1. **构建**（本地）：`cd pdc-program-management && npm run build`（或直接依赖 Cloud Build 构建）
2. **打包上传**：源码 tar.gz（排除 node_modules/.next/.git/.tools/.env*）→ PUT 到 `gs://run-sources-pdc-digital-system-asia-east1/source/pdc-{ts}.tgz`
3. **Cloud Build**：POST `cloudbuild.googleapis.com/v1/projects/pdc-digital-system/builds`，step = `docker build -t asia-east1-docker.pkg.dev/pdc-digital-system/cloud-run-source-deploy/pdc-program-management:latest .`，轮询到 SUCCESS
4. **更新服务**：GET → 改 `spec.template.spec.containers[0].image` → PUT `run.googleapis.com/v1/projects/pdc-digital-system/locations/asia-east1/services/pdc-program-management`（body 需 `apiVersion: serving.knative.dev/v1` + `kind: Service` + metadata + spec）
5. 验证：`/api/auth/providers`、`/login`、`/roadmap` 200

> 代理：所有 Google API 请求走 `HTTPS_PROXY=http://10.99.93.35:8080`。登录/授权走 `gcloud auth application-default login`（ADC，仅 sheets/cloud-platform scope——**无 drive scope，无法自动加表权限**）。

---

## 6. 权限矩阵（谁有权限）

| 角色 | 判定 | 能力 |
|---|---|---|
| 管理员 | `EDITOR_EMAILS` 内 | 登录 + 编辑 |
| 已审批用户 | Access Requests 表 `Approved` | 登录 + 编辑 |
| 未审批用户 | 其他 | 拒登（提示审批中） |
| 匿名 | — | 只看首页，可提交申请 |

**待办（用户手动）**：Access Requests 表需共享给服务账号 `pdc-digital-system@pdc-digital-system.iam.gserviceaccount.com`（编辑器）——否则申请写入/审批读取不通。

---

## 7. 常见操作

- **本地开发**：`npm run dev`（需代理：`HTTPS_PROXY/HTTP_PROXY=10.99.93.35:8080` + `NODE_OPTIONS=--use-env-proxy`）
- **类型检查**：`npx tsc --noEmit`
- **筛选器/选项变更**：改 `src/lib/constants.ts`（PRODUCT_FAMILY_OPTIONS / DESIGN_TEAM_OPTIONS / FAMILY_COLORS）
- **审批某人**：Google Sheets → Access Requests → 该行 Status 改 `Approved`（60s 生效）
- **加新页面**：`src/app/<name>/page.tsx` + `src/lib/nav.ts`（导航项）+ 标题映射（TopNav `PAGE_TITLES`）
- **git**：本机无系统 git，用 `Motorola project schedule/.tools/mingit/cmd/git.exe`（PortableGit，2.55.0）

---

## 8. 已知注意事项 / 未决事项

1. **服务账号权限**：Access Requests 表未共享给服务账号（用户待操作）→ 同事申请/审批链路暂不通
2. **EDEITOR_EMAILS**：线上已设 `yuanyl10@motorola.com`；本地 `.env.local` 未设（本地登录走审批表）
3. **孤儿分析脚本**：仓库根 `analyze-*.py`、`check-rd2.py`、`compare-nav.py` 为旧分析文件（未提交，可清理）
4. **OCR 脚本**：`pdc-program-management/scripts/ocr.ps1`（Windows OCR，本机工具，未提交）
5. **本地 MiniCPM-V**：Ollama `minicpm-v4.6` 可读图（`http://127.0.0.1:11434`，模型目录 `D:\Minicpm v4.6\models`）——用于截图/图片理解
6. **未来方向**（未实现，仅设计）：页面级 RBAC（角色→权限→页面）、`/admin` 审批后台、Role 列

---

*交接完成。遇到问题先看 `src/lib/` 与 `src/app/api/` 注释，多数决策点已写入代码注释。*
