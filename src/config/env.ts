import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_URL: z.string().min(1).default("http://localhost:5173"),
  OPENAI_API_KEY: z.string().default(""),
  OPENAI_MODEL: z.string().min(1).default("gpt-5.4-mini"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters long"),
  INSTRUCTOR_PASSWORD: z.string().min(8, "INSTRUCTOR_PASSWORD must be at least 8 characters long")
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const formatted = parsed.error.flatten().fieldErrors;
  throw new Error(`Invalid environment configuration: ${JSON.stringify(formatted)}`);
}

const data = parsed.data;
const clientUrls = data.CLIENT_URL.split(",")
  .map((value) => value.trim())
  .filter((value) => value.length > 0);

export const env = {
  port: data.PORT,
  clientUrls,
  openAiApiKey: data.OPENAI_API_KEY,
  openAiModel: data.OPENAI_MODEL,
  jwtSecret: data.JWT_SECRET,
  instructorPassword: data.INSTRUCTOR_PASSWORD
} as const;
