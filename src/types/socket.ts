import { AuthenticatedUser } from "./auth";
import {
  InstructorDashboard,
  Question,
  QuestionSummary,
  SafeSessionStateResponse,
  StudentHistoryResponse,
  SafeStudentResult,
  SessionSnapshot
} from "./lecture";

export interface InstructorSetQuestionsPayload {
  questions: Question[];
}

export interface InstructorStartQuestionPayload {
  questionId: string;
}

export interface StudentSubmitAnswerPayload {
  questionId: string;
  answer: string;
}

export interface InstructorGradeAnswersPayload {
  questionId: string;
}

export interface ErrorEventPayload {
  code: string;
  message: string;
}

export interface ClientToServerEvents {
  "session:requestState": () => void;
  "instructor:setQuestions": (payload: InstructorSetQuestionsPayload) => void;
  "instructor:startQuestion": (payload: InstructorStartQuestionPayload) => void;
  "student:submitAnswer": (payload: StudentSubmitAnswerPayload) => void;
  "student:requestHistory": () => void;
  "instructor:gradeAnswers": (payload: InstructorGradeAnswersPayload) => void;
  "instructor:nextQuestion": () => void;
  "instructor:resetSession": () => void;
}

export interface ServerToClientEvents {
  "session:state": (payload: SafeSessionStateResponse) => void;
  "instructor:dashboard": (payload: InstructorDashboard) => void;
  "question:started": (payload: QuestionSummary) => void;
  "student:submissionComplete": (payload: { questionId: string; submittedAt: string }) => void;
  "session:allSubmitted": (payload: { questionId: string; totalStudents: number }) => void;
  "grading:started": (payload: { questionId: string; totalSubmissions: number }) => void;
  "grading:completed": (payload: { questionId: string; gradedCount: number }) => void;
  "student:result": (payload: SafeStudentResult) => void;
  "student:history": (payload: StudentHistoryResponse) => void;
  "question:changed": (payload: QuestionSummary) => void;
  "error:event": (payload: ErrorEventPayload) => void;
}

export interface InterServerEvents {
  ping: () => void;
}

export interface SocketData {
  auth?: AuthenticatedUser;
}
