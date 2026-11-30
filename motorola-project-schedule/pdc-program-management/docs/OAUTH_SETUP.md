# Google OAuth Client 创建指引(PDC Program Management)

登录功能使用 Google OAuth。按以下步骤在 Google Cloud Console 创建 Client。

## 1. 打开凭据页面

浏览器打开(确保右上角项目是 **pdc-digital-system**):

https://console.cloud.google.com/apis/credentials

## 2. 配置 OAuth consent screen(首次需配置)

1. 左侧 **OAuth consent screen** → **Create**
2. Audience / User type:
   - 系统需要同时支持 `@motorola.com` 和 `@lenovo.com`。如果两种邮箱不属于同一个 Google Workspace 组织，必须选 **External**；选择 **Internal** 会在 Google OAuth 层直接拒绝另一个组织的账号，代码中的邮箱白名单无法绕过。
   - 若应用仍处于 Testing，需要把实际测试账号加入 **Test users**；准备正式给同事使用时再按公司合规要求发布到 Production。
3. App name:`PDC Program Management`
4. User support email / Developer contact:`yuanyl10@motorola.com`
5. Save

## 3. 创建 OAuth Client ID

1. **Credentials** → **Create credentials** → **OAuth client ID**
2. Application type:**Web application**
3. Name:`PDC Program Management Web`
4. **Authorized JavaScript origins**(本地开发):
   - `http://localhost:3000`
5. **Authorized redirect URIs**:
   - 本地:`http://localhost:3000/api/auth/callback/google`
   - 线上(部署后 Cloud Run 域名,形如):
     `https://pdc-program-management-xxxxxxxx-uc.a.run.app/api/auth/callback/google`
6. **Create** → 弹窗显示 **Client ID** 和 **Client Secret**,复制发给开发配置。

## 4. 配置到项目

把 Client ID / Secret 填入 `pdc-program-management/.env.local`:

```
GOOGLE_CLIENT_ID=<Client ID>
GOOGLE_CLIENT_SECRET=<Client Secret>
```

部署到 Cloud Run 时,同样需要这两个值(scripts/deploy.sh 会读取)。
