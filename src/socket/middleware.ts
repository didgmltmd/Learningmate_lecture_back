import { z, ZodType } from "zod";
import { Socket } from "socket.io";

import { AppError } from "../middleware/errorHandler";
import { assertRateLimit, SocketRateLimiter } from "../middleware/rateLimit";
import { SessionService } from "../services/sessionService";
import { UserRole } from "../types/auth";
import { SessionStatus } from "../types/lecture";
import { ClientToServerEvents, InterServerEvents, ServerToClientEvents, SocketData } from "../types/socket";
import { logger } from "../utils/logger";

type LectureSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

interface GuardOptions<TSchema extends ZodType> {
  socket: LectureSocket;
  sessionService: SessionService;
  eventName: string;
  schema?: TSchema;
  role?: UserRole;
  allowedStatuses?: SessionStatus[];
  rateLimit?: {
    limiter: SocketRateLimiter;
    bucket: string;
    max: number;
    windowMs: number;
  };
}

export const requireAuthenticated = (socket: LectureSocket) => {
  const auth = socket.data.auth;
  if (!auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication required");
  }

  return auth;
};

export const requireInstructor = (socket: LectureSocket) => {
  const auth = requireAuthenticated(socket);
  if (auth.role !== "instructor") {
    throw new AppError(403, "FORBIDDEN", "Instructor access required");
  }

  return auth;
};

export const requireStudent = (socket: LectureSocket) => {
  const auth = requireAuthenticated(socket);
  if (auth.role !== "student" || !auth.studentId) {
    throw new AppError(403, "FORBIDDEN", "Student access required");
  }

  return auth;
};

export const guardSocketEvent = async <TSchema extends ZodType, TResult>(
  options: GuardOptions<TSchema>,
  rawPayload: unknown,
  handler: (context: {
    payload: TSchema extends ZodType ? z.infer<TSchema> : undefined;
  }) => Promise<TResult> | TResult
): Promise<void> => {
  const { socket, sessionService, eventName, schema, role, allowedStatuses, rateLimit } = options;

  try {
    const auth = requireAuthenticated(socket);

    if (role === "instructor") {
      requireInstructor(socket);
    }

    if (role === "student") {
      requireStudent(socket);
    }

    if (allowedStatuses) {
      sessionService.requireStatus(allowedStatuses);
    }

    if (rateLimit) {
      assertRateLimit(
        rateLimit.limiter,
        `${rateLimit.bucket}:${auth.userId}`,
        rateLimit.max,
        rateLimit.windowMs,
        `${eventName}:rate_limit`,
        auth.userId,
        socket.handshake.address
      );
    }

    const payload = schema ? schema.parse(rawPayload) : undefined;

    await handler({
      payload: payload as TSchema extends ZodType ? z.infer<TSchema> : undefined
    });
  } catch (error) {
    const appError =
      error instanceof AppError
        ? error
        : error instanceof z.ZodError
          ? new AppError(400, "VALIDATION_ERROR", "Invalid request payload")
          : new AppError(400, "BAD_REQUEST", error instanceof Error ? error.message : "Request failed");

    logger.warn({
      event: eventName,
      message: appError.message,
      userId: socket.data.auth?.userId,
      role: socket.data.auth?.role,
      socketId: socket.id,
      ip: socket.handshake.address,
      code: appError.code
    });

    socket.emit("error:event", {
      code: appError.code,
      message: appError.message
    });
  }
};
