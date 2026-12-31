import { createServer } from 'node:http';
import { loadDotEnv, resolveConfig } from './config.mjs';
import { createGamesModule } from './index.mjs';

loadDotEnv();
const config = resolveConfig();
const gamesModule = createGamesModule(config);

await gamesModule.ready;

const server = createServer((req, res) => {
  gamesModule(req, res);
});

server.listen(config.port, config.host, () => {
  const catalog = gamesModule.vault.listCatalog();
  const baseUrl = `http://${config.host}:${config.port}${config.basePath}`;
  console.log(`[FrivVault] Portal activ la ${baseUrl}`);
  console.log(`[FrivVault] Jocuri încărcate: ${catalog.length}`);
});
