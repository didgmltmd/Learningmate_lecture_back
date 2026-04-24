type LogLevel = "info" | "warn" | "error";

interface LogPayload {
  event: string;
  message: string;
  userId?: string;
  role?: string;
  socketId?: string;
  ip?: string;
  code?: string;
  status?: string;
  metadata?: Record<string, unknown>;
}

const writeLog = (level: LogLevel, payload: LogPayload): void => {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    ...payload
  };

  const serialized = JSON.stringify(entry);

  if (level === "error") {
    console.error(serialized);
    return;
  }

  if (level === "warn") {
    console.warn(serialized);
    return;
  }

  console.log(serialized);
};

export const logger = {
  info: (payload: LogPayload): void => writeLog("info", payload),
  warn: (payload: LogPayload): void => writeLog("warn", payload),
  error: (payload: LogPayload): void => writeLog("error", payload)
};
