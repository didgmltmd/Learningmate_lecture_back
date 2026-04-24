import OpenAI from "openai";
import { z } from "zod";

import { env } from "../config/env";
import { createPrompt } from "../utils/createPrompt";
import { GradingResult, Question, StructuredGradingResponse, Submission } from "../types/lecture";
import { logger } from "../utils/logger";

const MAX_GRADE_SCORE = 100;

const gradingSchema = z
  .object({
    score: z.number().finite(),
    feedback: z.string().max(2000),
    improvements: z.array(z.string().max(5000)).max(10),
    weaknesses: z.array(z.string().max(1200)).max(10)
  })
  .strict();

const sanitizePlainText = (value: string, maxLength: number): string =>
  value
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .trim()
    .slice(0, maxLength);

const fallbackResult = (): GradingResult => ({
  score: 0,
  feedback: "채점에 실패했습니다.",
  improvements: [],
  weaknesses: [],
  gradedAt: new Date().toISOString()
});

const isCodeQuestion = (question: Question): boolean => {
  const type = question.questionType?.toLowerCase() ?? "";

  return Boolean(
    question.solutionCode ||
      question.givenCode ||
      type.includes("code") ||
      type.includes("coding") ||
      type.includes("program")
  );
};

const ensureModelAnswerImprovement = (question: Question, improvements: string[]): string[] => {
  if (!question.solutionCode || !isCodeQuestion(question)) {
    return improvements;
  }

  const solution = question.solutionCode.trim();
  const alreadyIncluded = improvements.some((item) => item.includes(solution.slice(0, 80)));

  if (alreadyIncluded) {
    return improvements;
  }

  return [
    ...improvements,
    `모범 답안 코드는 다음과 같습니다.\n${solution}`
  ].slice(0, 10);
};

export class GradingService {
  private readonly client: OpenAI | null;

  constructor() {
    this.client = env.openAiApiKey
      ? new OpenAI({
          apiKey: env.openAiApiKey
        })
      : null;
  }

  public async gradeSubmission(question: Question, submission: Submission): Promise<GradingResult> {
    if (!this.client) {
      logger.warn({
        event: "grading:missing_api_key",
        message: "OPENAI_API_KEY is not configured"
      });
      return fallbackResult();
    }

    const prompt = createPrompt(question, submission);

    try {
      const response = await this.client.responses.create({
        model: env.openAiModel,
        instructions: prompt.instructions,
        input: prompt.input,
        text: {
          format: {
            type: "json_schema",
            name: "grading_result",
            strict: true,
            schema: {
              type: "object",
              additionalProperties: false,
              required: ["score", "feedback", "improvements", "weaknesses"],
              properties: {
                score: { type: "number" },
                feedback: { type: "string" },
                improvements: {
                  type: "array",
                  items: { type: "string" }
                },
                weaknesses: {
                  type: "array",
                  items: { type: "string" }
                }
              }
            }
          }
        }
      });

      const parsed = this.parseResponse(response.output_text);
      const improvements = parsed.improvements
        .map((item) => sanitizePlainText(item, 5000))
        .filter(Boolean);

      return {
        score: Math.max(0, Math.min(MAX_GRADE_SCORE, parsed.score)),
        feedback: sanitizePlainText(parsed.feedback, 2000) || "채점에 실패했습니다.",
        improvements: ensureModelAnswerImprovement(question, improvements),
        weaknesses: parsed.weaknesses
          .map((item) => sanitizePlainText(item, 1200))
          .filter(Boolean),
        gradedAt: new Date().toISOString()
      };
    } catch (error) {
      logger.error({
        event: "grading:request_failed",
        message: error instanceof Error ? error.message : "Unknown OpenAI error",
        code: "OPENAI_REQUEST_FAILED"
      });
      return fallbackResult();
    }
  }

  private parseResponse(rawText: string): StructuredGradingResponse {
    try {
      const parsedJson = JSON.parse(rawText) as unknown;
      return gradingSchema.parse(parsedJson);
    } catch (error) {
      logger.warn({
        event: "grading:parse_failed",
        message: error instanceof Error ? error.message : "Invalid grading response",
        code: "OPENAI_PARSE_FAILED"
      });
      return {
        score: 0,
        feedback: "채점에 실패했습니다.",
        improvements: [],
        weaknesses: []
      };
    }
  }
}
