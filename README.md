# PDC Digital System

PDC 项目管理系统的完整源码、原型与设计资源。

## 目录

| 目录 | 内容 |
| --- | --- |
| `motorola-project-schedule/pdc-program-management` | Next.js 主应用、API、测试与部署脚本 |
| `automation-workflow-prototype` | 自动化工作流原型 |
| `design-concepts` | 设计方案、页面效果图及动画预览 |
| `pencil` | Pencil 设计源文件与导出图片 |
| `pictures from power bi` | Power BI 参考图片 |
| `tpm schedule` | TPM 排期页面与 Apps Script |
| `pdc-frontend-pages.zip` | 前端页面导出包 |

## 本地启动

安装 Node.js 22 后，在主应用目录执行：

```sh
cd motorola-project-schedule/pdc-program-management
npm ci
cp .env.local.example .env.local
# 按照应用 README 配置自己的 Google OAuth、Google Sheets 与认证环境
npm run dev
```

更多配置见 [主应用说明](motorola-project-schedule/pdc-program-management/README.md)。

## 公开版本说明

此仓库是当前工作目录的源码快照，包含尚未提交到原子项目仓库的最新文件。
依赖、构建缓存、本地密钥、上传文件及业务数据备份不包含在公开版本中。
原子项目的 Git 历史没有合并到此仓库。
