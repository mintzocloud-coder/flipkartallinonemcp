import { startStdioServer } from './server.js';

startStdioServer().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
