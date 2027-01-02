import * as fs from 'node:fs';
import * as path from 'node:path';
import * as dotenv from 'dotenv';

process.env.NODE_ENV = 'test';

const envTestPath = path.resolve(__dirname, '../.env.test');
if (!fs.existsSync(envTestPath)) {
  throw new Error(
    `Missing ${envTestPath}. E2E tests require an isolated test database configuration in backend/.env.test.`,
  );
}

const parsed = dotenv.parse(fs.readFileSync(envTestPath, 'utf8'));
for (const [key, value] of Object.entries(parsed)) {
  process.env[key] = value;
}

const dbUrlRaw = process.env.DATABASE_URL;
if (!dbUrlRaw) {
  throw new Error('DATABASE_URL must be defined in backend/.env.test');
}

const dbName = new URL(dbUrlRaw).pathname.replace(/^\/+/, '');
if (dbName !== 'garments_test_db' && !dbName.endsWith('_test')) {
  throw new Error(
    `Refusing to run E2E tests against non-test database "${dbName}". Expected "garments_test_db".`,
  );
}
