import jwt from "jsonwebtoken";
import { Request } from "express";
import { z } from "zod";

import { env } from "../config/env";
import { AppError } from "./errorHandler";
import { AuthTokenPayload, AuthenticatedUser } from "../types/auth";

const normalizeString = (value: string, maxLength: number): string =>
  value
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/[<>]/g, "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .trim()
    .slice(0, maxLength);

const authPayloadGuard = (payload: unknown): AuthenticatedUser => {
  if (!payload || typeof payload !== "object") {
    throw new AppError(401, "INVALID_TOKEN", "Authentication failed");
  }

  const record = payload as Record<string, unknown>;
  const userId = typeof record.userId === "string" ? normalizeString(record.userId, 64) : "";
  const role = record.role === "instructor" || record.role === "student" ? record.role : null;
  const studentId =
    typeof record.studentId === "string" ? normalizeString(record.studentId, 64) : undefined;
  const name = typeof record.name === "string" ? normalizeString(record.name, 80) : undefined;

  if (!userId || !role) {
    throw new AppError(401, "INVALID_TOKEN", "Authentication failed");
  }

  if (role === "student" && (!studentId || !name)) {
    throw new AppError(401, "INVALID_TOKEN", "Authentication failed");
  }

  return {
    userId,
    role,
    studentId,
    name
  };
};

export const verifyJwtToken = (token: string): AuthenticatedUser => {
  try {
    const decoded = jwt.verify(token, env.jwtSecret) as AuthTokenPayload;
    return authPayloadGuard(decoded);
  } catch (_error) {
    throw new AppError(401, "INVALID_TOKEN", "Authentication failed");
  }
};

export const issueJwtToken = (payload: AuthTokenPayload): string =>
  jwt.sign(payload, env.jwtSecret, {
    algorithm: "HS256",
    expiresIn: "12h"
  });

export const devInstructorLoginSchema = z
  .object({
    password: z.string().trim().min(1).max(200)
  })
  .strict();

export const devStudentLoginSchema = z
  .object({
    userId: z.string().trim().min(1).max(64),
    studentId: z.string().trim().min(1).max(64),
    name: z.string().trim().min(1).max(80)
  })
  .strict();

export const sanitizeAuthText = (value: string, maxLength: number): string =>
  normalizeString(value, maxLength);

export const extractBearerToken = (request: Request): string | null => {
  const header = request.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return null;
  }

  return header.slice("Bearer ".length).trim();
};
