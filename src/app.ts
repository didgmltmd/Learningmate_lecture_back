import cors from "cors";
import express, { Express, Request, Response } from "express";
import helmet from "helmet";
import { ZodError } from "zod";

import { env } from "./config/env";
import {
  devInstructorLoginSchema,
  devStudentLoginSchema,
  issueJwtToken,
  sanitizeAuthText
} from "./middleware/auth";
import { createApiRateLimit } from "./middleware/rateLimit";
import { AppError, errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { SessionService } from "./services/sessionService";
import { logger } from "./utils/logger";

export const createApp = (sessionService: SessionService): Express => {
  const app = express();

  app.disable("x-powered-by");
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          connectSrc: ["'self'", ...env.clientUrls],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          frameAncestors: ["'none'"]
        }
      },
      referrerPolicy: {
        policy: "no-referrer"
      }
    })
  );
  app.use(
    cors({
      origin: env.clientUrls,
      credentials: true
    })
  );
  app.use(express.json({ limit: "100kb" }));
  app.use(createApiRateLimit());

  app.get("/health", (_request: Request, response: Response) => {
    response.status(200).json({
      ok: true,
      timestamp: new Date().toISOString()
    });
  });

  app.get("/api/session", (_request: Request, response: Response) => {
    response.status(200).json(sessionService.getSafeStateResponse());
  });

  app.post("/api/auth/dev/instructor", (request: Request, response: Response, next) => {
    try {
      const payload = devInstructorLoginSchema.parse(request.body);
      const password = sanitizeAuthText(payload.password, 200);

      if (password !== env.instructorPassword) {
        logger.warn({
          event: "auth:dev_instructor_login_failed",
          message: "Invalid instructor password",
          ip: request.ip,
          code: "INVALID_CREDENTIALS"
        });
        next(new AppError(401, "INVALID_CREDENTIALS", "Invalid credentials"));
        return;
      }

      const user = {
        userId: "instructor-dev",
        role: "instructor" as const
      };

      const accessToken = issueJwtToken(user);

      logger.info({
        event: "auth:dev_instructor_login",
        message: "Issued development instructor token",
        userId: user.userId,
        role: user.role,
        ip: request.ip
      });

      response.status(200).json({
        accessToken,
        user
      });
    } catch (error) {
      if (error instanceof ZodError) {
        next(new AppError(400, "VALIDATION_ERROR", "Invalid login payload"));
        return;
      }

      next(error);
    }
  });

  app.post("/api/auth/dev/student", (request: Request, response: Response, next) => {
    try {
      const payload = devStudentLoginSchema.parse(request.body);
      const user = {
        userId: sanitizeAuthText(payload.userId, 64),
        role: "student" as const,
        studentId: sanitizeAuthText(payload.studentId, 64),
        name: sanitizeAuthText(payload.name, 80)
      };

      const accessToken = issueJwtToken(user);

      logger.info({
        event: "auth:dev_student_login",
        message: "Issued development student token",
        userId: user.userId,
        role: user.role,
        ip: request.ip,
        metadata: {
          studentId: user.studentId
        }
      });

      response.status(200).json({
        accessToken,
        user
      });
    } catch (error) {
      if (error instanceof ZodError) {
        next(new AppError(400, "VALIDATION_ERROR", "Invalid login payload"));
        return;
      }

      next(error);
    }
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};
