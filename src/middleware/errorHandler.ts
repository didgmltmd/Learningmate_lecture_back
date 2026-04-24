import { NextFunction, Request, Response } from "express";

import { logger } from "../utils/logger";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const notFoundHandler = (_request: Request, _response: Response, next: NextFunction): void => {
  next(new AppError(404, "NOT_FOUND", "Resource not found"));
};

export const errorHandler = (
  error: Error,
  request: Request,
  response: Response,
  _next: NextFunction
): void => {
  if (error instanceof AppError) {
    logger.warn({
      event: "http:error",
      message: error.message,
      code: error.code,
      ip: request.ip
    });
    response.status(error.statusCode).json({
      code: error.code,
      message: error.message
    });
    return;
  }

  logger.error({
    event: "http:error",
    message: error.message,
    code: "INTERNAL_SERVER_ERROR",
    ip: request.ip
  });
  response.status(500).json({
    code: "INTERNAL_SERVER_ERROR",
    message: "Internal server error"
  });
};
