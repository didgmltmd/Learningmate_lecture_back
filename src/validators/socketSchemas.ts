import { z } from "zod";

const pdfReferenceSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    fileUrl: z.string().trim().min(1).max(500),
    page: z.number().int().min(1).max(1000).optional(),
    section: z.string().trim().max(200).optional(),
    keywords: z.array(z.string().trim().min(1).max(80)).max(12).optional()
  })
  .strict();

export const questionSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().min(1).max(3000),
    imageUrl: z.string().trim().max(500).optional(),
    expectedAnswer: z.string().trim().max(3000).optional(),
    rubric: z.string().trim().max(3000).optional(),
    pdfReference: pdfReferenceSchema.optional(),
    maxScore: z.number().finite().min(1).max(100)
  })
  .strict();

export const instructorSetQuestionsSchema = z
  .object({
    questions: z.array(questionSchema).min(1).max(100)
  })
  .strict();

export const instructorStartQuestionSchema = z
  .object({
    questionId: z.string().trim().min(1).max(64)
  })
  .strict();

export const studentSubmitAnswerSchema = z
  .object({
    questionId: z.string().trim().min(1).max(64),
    answer: z.string().trim().min(1).max(3000)
  })
  .strict();

export const instructorGradeAnswersSchema = z
  .object({
    questionId: z.string().trim().min(1).max(64)
  })
  .strict();
