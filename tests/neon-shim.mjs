// テスト用: @neondatabase/serverless の代わりに、メモリ上の Postgres (PGlite) を使う。
import { PGlite } from '@electric-sql/pglite';

const pg = new PGlite();
await pg.exec(`CREATE TABLE app_state (key text PRIMARY KEY, data jsonb NOT NULL, version int NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE app_state_history (id bigserial PRIMARY KEY, key text NOT NULL, version int NOT NULL, data jsonb NOT NULL, saved_at timestamptz NOT NULL DEFAULT now());`);

export function neon() {
  return async (strings, ...values) => {
    const text = strings.reduce((out, s, i) => out + '$' + i + s);
    return (await pg.query(text, values)).rows;
  };
}
export const raw = pg;
