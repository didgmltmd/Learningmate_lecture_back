import { Question, Submission } from "../types/lecture";

interface PromptBundle {
  instructions: string;
  input: string;
}

export const createPrompt = (question: Question, submission: Submission): PromptBundle => ({
  instructions: [
    "You are an automatic grader for short-answer programming submissions.",
    "Return JSON only and follow the provided JSON schema exactly.",
    "Write feedback, weaknesses, and improvements in Korean.",
    "Grade on a 0 to 100 scale.",
    "Use deduction-based grading and explain clearly why points were deducted.",
    "feedback must contain the overall evaluation and the core reason for the final score.",
    "weaknesses must list deducted items one by one.",
    "Every weakness item must start with '-n점' and explain which requirement was missing or incorrect.",
    "improvements must be based on the student's submitted answer.",
    "Explain how to revise that exact answer so it becomes closer to the correct answer.",
    "For code-writing, code-fill, and code-modification questions, improvements must include a complete correct answer code when solutionCode is provided.",
    "If the student answer is empty, says they do not know, or is mostly unrelated, do not only say the student does not know. Give the minimum correct answer and include the complete model answer code.",
    "Put the complete model answer code in one improvements item after a short Korean sentence such as '모범 답안 코드는 다음과 같습니다.'",
    "Do not omit setup(), loop(), declarations, arrays, helper functions, or required includes from model answer code.",
    "Use plain text only. Do not output HTML, Markdown, code fences, or tags."
  ].join(" "),
  input: [
    `문제 제목: ${question.title}`,
    `문제 유형: ${question.questionType ?? "없음"}`,
    `문제 설명: ${question.description}`,
    `제공 코드: ${question.givenCode ?? "없음"}`,
    `정답 코드: ${question.solutionCode ?? "없음"}`,
    `해설: ${question.explanation ?? "없음"}`,
    `기대 답안: ${question.expectedAnswer ?? "없음"}`,
    `채점 기준: ${question.rubric ?? "없음"}`,
    "채점 기준은 100점 만점입니다.",
    `학생 답안: ${submission.answer}`
  ].join("\n")
});
