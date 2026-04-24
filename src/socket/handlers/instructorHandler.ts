import { Server, Socket } from "socket.io";

import { SocketRateLimiter } from "../../middleware/rateLimit";
import { SessionService } from "../../services/sessionService";
import { GradingService } from "../../services/gradingService";
import { ClientToServerEvents, InterServerEvents, ServerToClientEvents, SocketData } from "../../types/socket";
import {
  instructorGradeAnswersSchema,
  instructorSetQuestionsSchema,
  instructorStartQuestionSchema
} from "../../validators/socketSchemas";
import { guardSocketEvent, requireInstructor } from "../middleware";
import { logger } from "../../utils/logger";

type LectureIo = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type LectureSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

const emitInstructorState = (io: LectureIo, sessionService: SessionService): void => {
  io.emit("session:state", sessionService.getSafeStateResponse());
  io.to("room:instructor").emit("instructor:dashboard", sessionService.getInstructorDashboard());
};

const emitStudentHistoriesIfFinished = (io: LectureIo, sessionService: SessionService): void => {
  if (sessionService.getStatus() !== "finished") {
    return;
  }

  for (const student of sessionService.getConnectedStudents()) {
    io.to(student.socketId).emit("student:history", sessionService.getStudentHistory(student.userId));
  }
};

export const registerInstructorHandlers = (
  io: LectureIo,
  socket: LectureSocket,
  sessionService: SessionService,
  gradingService: GradingService,
  instructorRateLimiter: SocketRateLimiter
): void => {
  socket.on("instructor:setQuestions", async (rawPayload) => {
    await guardSocketEvent(
      {
        socket,
        sessionService,
        eventName: "instructor:setQuestions",
        schema: instructorSetQuestionsSchema,
        role: "instructor",
        allowedStatuses: ["waiting", "result", "finished"],
        rateLimit: {
          limiter: instructorRateLimiter,
          bucket: "instructor",
          max: 20,
          windowMs: 30_000
        }
      },
      rawPayload,
      ({ payload }) => {
        const auth = requireInstructor(socket);
        sessionService.setQuestions(payload.questions);
        logger.info({
          event: "instructor:setQuestions",
          message: "Questions updated",
          userId: auth.userId,
          role: auth.role,
          socketId: socket.id,
          ip: socket.handshake.address,
          metadata: {
            questionCount: payload.questions.length
          }
        });

        emitInstructorState(io, sessionService);
      }
    );
  });

  socket.on("instructor:startQuestion", async (rawPayload) => {
    await guardSocketEvent(
      {
        socket,
        sessionService,
        eventName: "instructor:startQuestion",
        schema: instructorStartQuestionSchema,
        role: "instructor",
        allowedStatuses: ["waiting", "result"],
        rateLimit: {
          limiter: instructorRateLimiter,
          bucket: "instructor",
          max: 20,
          windowMs: 30_000
        }
      },
      rawPayload,
      ({ payload }) => {
        const auth = requireInstructor(socket);
        const summary = sessionService.startQuestion(payload.questionId);

        logger.info({
          event: "instructor:startQuestion",
          message: "Question started",
          userId: auth.userId,
          role: auth.role,
          socketId: socket.id,
          ip: socket.handshake.address,
          metadata: {
            questionId: payload.questionId
          }
        });

        io.emit("question:started", summary);
        emitInstructorState(io, sessionService);
      }
    );
  });

  socket.on("instructor:gradeAnswers", async (rawPayload) => {
    await guardSocketEvent(
      {
        socket,
        sessionService,
        eventName: "instructor:gradeAnswers",
        schema: instructorGradeAnswersSchema,
        role: "instructor",
        allowedStatuses: ["answering"],
        rateLimit: {
          limiter: instructorRateLimiter,
          bucket: "instructor",
          max: 10,
          windowMs: 30_000
        }
      },
      rawPayload,
      async ({ payload }) => {
        const auth = requireInstructor(socket);
        const currentQuestion = sessionService.getCurrentQuestion();

        if (!currentQuestion || currentQuestion.id !== payload.questionId) {
          throw new Error("Question mismatch");
        }

        if (!sessionService.areAllConnectedStudentsSubmitted()) {
          throw new Error("Not all connected students have submitted");
        }

        const submissions = sessionService.getSubmissionSocketTargets(payload.questionId);
        if (submissions.length === 0) {
          throw new Error("No submissions available");
        }

        sessionService.markGrading();
        emitInstructorState(io, sessionService);
        io.emit("grading:started", {
          questionId: payload.questionId,
          totalSubmissions: submissions.length
        });

        logger.info({
          event: "instructor:gradeAnswers",
          message: "Grading started",
          userId: auth.userId,
          role: auth.role,
          socketId: socket.id,
          ip: socket.handshake.address,
          metadata: {
            questionId: payload.questionId,
            submissionCount: submissions.length
          }
        });

        for (const submission of submissions) {
          const result = await gradingService.gradeSubmission(currentQuestion, submission);
          sessionService.saveResult(payload.questionId, submission.userId, result);

          const targetSocketId = sessionService.getStudentSocketId(submission.userId);
          if (targetSocketId) {
            io.to(targetSocketId).emit("student:result", {
              questionId: payload.questionId,
              result
            });
          }
        }

        sessionService.markResult();
        emitInstructorState(io, sessionService);
        io.to("room:instructor").emit("grading:completed", {
          questionId: payload.questionId,
          gradedCount: submissions.length
        });
      }
    );
  });

  socket.on("instructor:nextQuestion", async () => {
    await guardSocketEvent(
      {
        socket,
        sessionService,
        eventName: "instructor:nextQuestion",
        role: "instructor",
        allowedStatuses: ["result"],
        rateLimit: {
          limiter: instructorRateLimiter,
          bucket: "instructor",
          max: 20,
          windowMs: 30_000
        }
      },
      undefined,
      () => {
        const auth = requireInstructor(socket);
        const summary = sessionService.nextQuestion();

        logger.info({
          event: "instructor:nextQuestion",
          message: "Moved to next question",
          userId: auth.userId,
          role: auth.role,
          socketId: socket.id,
          ip: socket.handshake.address,
          metadata: {
            nextQuestionId: summary.question?.id ?? null,
            status: summary.status
          }
        });

        io.emit("question:changed", summary);
        emitInstructorState(io, sessionService);
        emitStudentHistoriesIfFinished(io, sessionService);
      }
    );
  });

  socket.on("instructor:resetSession", async () => {
    await guardSocketEvent(
      {
        socket,
        sessionService,
        eventName: "instructor:resetSession",
        role: "instructor",
        allowedStatuses: ["waiting", "answering", "grading", "result", "finished"],
        rateLimit: {
          limiter: instructorRateLimiter,
          bucket: "instructor",
          max: 5,
          windowMs: 30_000
        }
      },
      undefined,
      () => {
        const auth = requireInstructor(socket);
        const summary = sessionService.resetSession();
        sessionService.setInstructorSocket(socket.id);

        logger.info({
          event: "instructor:resetSession",
          message: "Session reset",
          userId: auth.userId,
          role: auth.role,
          socketId: socket.id,
          ip: socket.handshake.address
        });

        io.emit("question:changed", summary);
        emitInstructorState(io, sessionService);
      }
    );
  });
};
