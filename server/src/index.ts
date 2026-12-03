import { createApp } from './app.js';

const DEFAULT_PORT = 5000;
const port = Number(process.env.PORT ?? DEFAULT_PORT);

const app = createApp();

app.listen(port, () => {
  console.log(`[server] listening on http://localhost:${port}`);
});
