import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function createStockSnapDb(seed = true): Promise<PGlite> {
  const db = new PGlite();
  const ddl = fs.readFileSync(path.resolve(__dirname, '../../db/schema.sql'), 'utf8');
  await db.exec(ddl);

  if (seed) {
    await db.query(`
      INSERT INTO skus (
