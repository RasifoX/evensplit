import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Application } from 'express';
import { Store } from './db.js';
import { formatMoney } from './money.js';
import { createRouter } from './routes.js';

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(here, '..');

export function createApp(store: Store): Application {
  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', join(projectRoot, 'views'));
  app.locals.fmt = formatMoney;
  app.use(express.urlencoded({ extended: true }));
  app.use(express.static(join(projectRoot, 'public')));
  app.use(createRouter(store));
  return app;
}

function main(): void {
  const dbPath = process.env.EVENSPLIT_DB ?? join(process.cwd(), 'data', 'evensplit.db');
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }
  const store = Store.open(dbPath);
  const app = createApp(store);
  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, () => {
    console.log(`evensplit listening on http://localhost:${port}`);
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
