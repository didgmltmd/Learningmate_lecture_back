import { Server, Socket } from "socket.io";

import { SocketRateLimiter } from "../../middleware/rateLimit";
import { SessionService } from "../../services/sessionService";
import { ClientToServerEvents, InterServerEvents, ServerToClientEvents, SocketData } from "../../types/socket";
import { studentSubmitAnswerSchema } from "../../validators/socketSchemas";
import { guardSocketEvent, requireStudent } from "../middleware";
import { logger } from "../../utils/logger";

type LectureIo = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type LectureSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

export const registerStudentHandlers = (
  io: LectureIo,
  socket: LectureSocket,
  sessionService: SessionService,
  submitRateLimiter: SocketRateLimiter
): void => {
  socket.on("student:submitAnswer", async (rawPayload) => {
    await guardSocketEvent(
      {
        socket,
        sessionService,
        eventName: "student:submitAnswer",
        schema: studentSubmitAnswerSchema,
        role: "student",
        allowedStatuses: ["answering"],
        rateLimit: {
          limiter: submitRateLimiter,
          bucket: "submit",
          max: 5,
          windowMs: 10_000
        }
      },
      rawPayload,
      ({ payload }) => {
        const auth = requireStudent(socket);
        const submission = sessionService.submitAnswer(auth, payload.questionId, payload.answer);

        logger.info({
          event: "student:submitAnswer",
          message: "Answer submitted",
          userId: auth.userId,
          role: auth.role,
          socketId: socket.id,
          ip: socket.handshake.address,
          metadata: {
            questionId: payload.questionId,
            answerLength: submission.answer.length
          }
        });

        socket.emit("student:submissionComplete", {
          questionId: payload.questionId,
          submittedAt: submission.submittedAt
        });

        io.emit("session:state", sessionService.getSafeStateResponse());
        io.to("room:instructor").emit("instructor:dashboard", sessionService.getInstructorDashboard());

        if (sessionService.areAllConnectedStudentsSubmitted()) {
          io.to("room:instructor").emit("session:allSubmitted", {
            questionId: payload.questionId,
            totalStudents: sessionService.getSnapshot().connectedStudents
          });
        }
      }
    );
  });

  socket.on("student:requestHistory", async () => {
    await guardSocketEvent(
      {
        socket,
        sessionService,
        eventName: "student:requestHistory",
        role: "student",
        allowedStatuses: ["finished"],
        rateLimit: {
          limiter: submitRateLimiter,
          bucket: "history",
          max: 10,
          windowMs: 30_000
        }
      },
      undefined,
      () => {
        const auth = requireStudent(socket);
        const history = sessionService.getStudentHistory(auth.userId);

        logger.info({
          event: "student:requestHistory",
          message: "Student history requested",
          userId: auth.userId,
          role: auth.role,
          socketId: socket.id,
          ip: socket.handshake.address
        });

        socket.emit("student:history", history);
      }
    );
  });
};
