import http from "http";

import { createApp } from "./app";
import { env } from "./config/env";
import { GradingService } from "./services/gradingService";
import { SessionService } from "./services/sessionService";
import { createSocketServer } from "./socket";
import { logger } from "./utils/logger";

const sessionService = new SessionService();
const gradingService = new GradingService();
const app = createApp(sessionService);
const httpServer = http.createServer(app);

createSocketServer(httpServer, sessionService, gradingService);

httpServer.listen(env.port, () => {
  logger.info({
    event: "server:start",
    message: `Server listening on port ${env.port}`,
    metadata: {
      clientUrls: env.clientUrls,
      openAiModel: env.openAiModel,
      note: "In-memory state resets when the server restarts"
    }
  });
});
