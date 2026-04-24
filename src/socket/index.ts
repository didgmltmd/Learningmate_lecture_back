import { Server as HttpServer } from "http";
import { Server, Socket } from "socket.io";

import { env } from "../config/env";
import { verifyJwtToken } from "../middleware/auth";
import { AppError } from "../middleware/errorHandler";
import { assertRateLimit, SocketRateLimiter } from "../middleware/rateLimit";
import { GradingService } from "../services/gradingService";
import { SessionService } from "../services/sessionService";
import { ClientToServerEvents, InterServerEvents, ServerToClientEvents, SocketData } from "../types/socket";
import { logger } from "../utils/logger";
import { registerInstructorHandlers } from "./handlers/instructorHandler";
import { registerStudentHandlers } from "./handlers/studentHandler";

const INSTRUCTOR_ROOM = "room:instructor";
const STUDENT_ROOM = "room:student";

type LectureSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

const connectionRateLimiter = new SocketRateLimiter();
const submitRateLimiter = new SocketRateLimiter();
const instructorRateLimiter = new SocketRateLimiter();

const getHandshakeToken = (socket: LectureSocket): string | null => {
  const authToken = socket.handshake.auth.token;
  if (typeof authToken === "string" && authToken.trim()) {
    return authToken.trim();
  }

  const header = socket.handshake.headers.authorization;
  if (typeof header === "string" && header.startsWith("Bearer ")) {
    return header.slice("Bearer ".length).trim();
  }

  return null;
};

export const createSocketServer = (
  httpServer: HttpServer,
  sessionService: SessionService,
  gradingService: GradingService
): Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData> => {
  const io = new Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>(httpServer, {
    cors: {
      origin: env.clientUrls,
      credentials: true
    },
    allowRequest: (request, callback) => {
      const origin = request.headers.origin;
      if (!origin || env.clientUrls.includes(origin)) {
        callback(null, true);
        return;
      }

      callback("Origin not allowed", false);
    }
  });

  io.use((socket, next) => {
    try {
      const ip = socket.handshake.address;
      assertRateLimit(connectionRateLimiter, `connect:${ip}`, 20, 60_000, "socket:connection", undefined, ip);

      const token = getHandshakeToken(socket);
      if (!token) {
        throw new AppError(401, "UNAUTHORIZED", "Authentication required");
      }

      const auth = verifyJwtToken(token);
      socket.data.auth = auth;

      logger.info({
        event: "socket:authenticated",
        message: "Socket authenticated",
        userId: auth.userId,
        role: auth.role,
        socketId: socket.id,
        ip
      });

      next();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Authentication failed";
      logger.warn({
        event: "socket:authentication_failed",
        message,
        socketId: socket.id,
        ip: socket.handshake.address
      });
      next(new Error("Authentication failed"));
    }
  });

  io.on("connection", (socket) => {
    const auth = socket.data.auth;
    if (!auth) {
      socket.disconnect(true);
      return;
    }

    if (auth.role === "instructor") {
      socket.join(INSTRUCTOR_ROOM);
      sessionService.setInstructorSocket(socket.id);
    }

    if (auth.role === "student") {
      socket.join(STUDENT_ROOM);
      sessionService.connectStudent(auth, socket.id);
    }

    socket.emit("session:state", sessionService.getSafeStateResponse());
    if (auth.role === "student" && sessionService.getStatus() === "finished") {
      socket.emit("student:history", sessionService.getStudentHistory(auth.userId));
    }
    io.to(INSTRUCTOR_ROOM).emit("instructor:dashboard", sessionService.getInstructorDashboard());

    socket.on("session:requestState", () => {
      try {
        socket.emit("session:state", sessionService.getSafeStateResponse());
        if (auth.role === "student" && sessionService.getStatus() === "finished") {
          socket.emit("student:history", sessionService.getStudentHistory(auth.userId));
        }
      } catch (error) {
        logger.warn({
          event: "session:requestState",
          message: error instanceof Error ? error.message : "Failed to emit session state",
          userId: auth.userId,
          role: auth.role,
          socketId: socket.id,
          ip: socket.handshake.address,
          code: "SESSION_STATE_ERROR"
        });
        socket.emit("error:event", {
          code: "SESSION_STATE_ERROR",
          message: "Unable to fetch session state"
        });
      }
    });

    registerStudentHandlers(io, socket, sessionService, submitRateLimiter);
    registerInstructorHandlers(io, socket, sessionService, gradingService, instructorRateLimiter);

    socket.on("disconnect", () => {
      try {
        if (auth.role === "instructor") {
          sessionService.clearInstructorSocket(socket.id);
        }

        if (auth.role === "student") {
          sessionService.disconnectStudentBySocketId(socket.id);
        }

        logger.info({
          event: "socket:disconnect",
          message: "Socket disconnected",
          userId: auth.userId,
          role: auth.role,
          socketId: socket.id,
          ip: socket.handshake.address
        });

        io.emit("session:state", sessionService.getSafeStateResponse());
        io.to(INSTRUCTOR_ROOM).emit("instructor:dashboard", sessionService.getInstructorDashboard());
      } catch (error) {
        logger.error({
          event: "socket:disconnect",
          message: error instanceof Error ? error.message : "Disconnect handling failed",
          userId: auth.userId,
          role: auth.role,
          socketId: socket.id,
          ip: socket.handshake.address,
          code: "DISCONNECT_ERROR"
        });
      }
    });
  });

  return io;
};
