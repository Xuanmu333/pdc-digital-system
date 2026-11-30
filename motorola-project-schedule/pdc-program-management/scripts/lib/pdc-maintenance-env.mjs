// Local maintenance entry points only. Do not import into the Cloud Run application.
import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const path = join(homedir(), '.config/pdc-program-management/sheets-auth/application_default_credentials.json');
const account = 'pdc-sheets-maint@pdc-digital-system.iam.gserviceaccount.com';
try {
  const stat = statSync(path);
  if (!stat.isFile() || (stat.mode & 0o077) !== 0) throw new Error();
  const config = JSON.parse(readFileSync(path, 'utf8'));
  if (config.type !== 'impersonated_service_account' ||
      config.source_credentials?.type !== 'authorized_user' ||
      config.service_account_impersonation_url !==
        `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${account}:generateAccessToken`) throw new Error();
} catch {
  throw new Error('Missing or invalid PDC keyless login. Follow the Sheets maintenance section of README.md.');
}
// Set before @next/env runs so a legacy .env.local cannot select a service-account key.
process.env.GOOGLE_APPLICATION_CREDENTIALS = path;
process.env.CLOUDSDK_ACTIVE_CONFIG_NAME = 'pdc-keyless';
