import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
process.env.DATABASE_URL = 'memory';
process.env.SESSION_SECRET = 'test-secret-only-for-local-tests';
process.env.APP_PASSCODE = 'test-passcode';
process.env.LOGIN_DELAY_MS = '1';
delete process.env.ORS_API_KEY;
