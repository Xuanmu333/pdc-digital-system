#!/bin/bash
# 本地开发 gcloud 授权脚本
# 在项目根目录运行:  bash scripts/gcloud-auth.sh
# 流程: 登录个人账号 → 配置 ADC → 设置项目 → 启用 Google Sheets API
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
GCLOUD="$ROOT/.tools/bin/gcloud"

echo "==> 1/4 登录 Google 账号 (yuanyl10@motorola.com) — 浏览器会弹出,请完成授权"
"$GCLOUD" auth login --launch-browser

echo "==> 2/4 配置 Application Default Credentials (ADC) — 浏览器会再次弹出"
# 必须显式带上 spreadsheets.readonly:ADC 默认 scope 不含 Sheets 数据访问权限
"$GCLOUD" auth application-default login --launch-browser \
  --scopes=openid,https://www.googleapis.com/auth/userinfo.email,https://www.googleapis.com/auth/cloud-platform,https://www.googleapis.com/auth/spreadsheets.readonly

echo "==> 3/4 设置项目 pdc-digital-system"
"$GCLOUD" config set project pdc-digital-system

echo "==> 4/4 启用 Google Sheets API"
"$GCLOUD" services enable sheets.googleapis.com

echo ""
echo "✅ 授权完成。当前账号:"
"$GCLOUD" auth list
echo ""
echo "ADC 凭据位置: $ROOT/.tools/gcloud-config/application_default_credentials.json"
echo "本地运行时请设置: export GOOGLE_APPLICATION_CREDENTIALS=\"$ROOT/.tools/gcloud-config/application_default_credentials.json\""
