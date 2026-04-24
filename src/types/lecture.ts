export type SessionStatus = "waiting" | "answering" | "grading" | "result" | "finished";

export interface Question {
  id: string;
  title: string;
  description: string;
  imageUrl?: string;
  topic?: string;
  questionType?: string;
  givenCode?: string;
  solutionCode?: string;
  explanation?: string;
  expectedAnswer?: string;
  rubric?: string;
  pdfReference?: PdfReference;
  maxScore: number;
}

export interface PdfReference {
  title: string;
  fileUrl: string;
  page?: number;
  section?: string;
  keywords?: string[];
}

export interface StudentSessionInfo {
  userId: string;
  studentId: string;
  name: string;
  socketId: string | null;
  connected: boolean;
  submitted: boolean;
}

export interface Submission {
  userId: string;
  studentId: string;
  answer: string;
  submittedAt: string;
}

export interface GradingResult {
  score: number;
  feedback: string;
  improvements: string[];
  weaknesses: string[];
  gradedAt: string;
}

export interface SessionState {
  currentQuestionIndex: number;
  questions: Question[];
  status: SessionStatus;
  students: Record<string, StudentSessionInfo>;
  submissions: Record<string, Record<string, Submission>>;
  results: Record<string, Record<string, GradingResult>>;
  instructorSocketId: string | null;
}

export interface QuestionSummary {
  question: Question | null;
  questionIndex: number;
  totalQuestions: number;
  status: SessionStatus;
}

export interface SessionSnapshot {
  status: SessionStatus;
  currentQuestion: Question | null;
  questionIndex: number;
  totalQuestions: number;
  totalStudents: number;
  connectedStudents: number;
  submittedStudents: number;
  allSubmitted: boolean;
}

export interface ScoreSummaryItem {
  userId: string;
  studentId: string;
  name: string;
  score: number;
  maxScore: number;
}

export interface InstructorDashboard {
  status: SessionStatus;
  currentQuestion: Question | null;
  totalStudents: number;
  connectedStudents: number;
  submittedStudents: number;
  pendingStudents: Array<Pick<StudentSessionInfo, "studentId" | "name">>;
  submittedStudentList: Array<Pick<StudentSessionInfo, "studentId" | "name">>;
  allSubmitted: boolean;
  gradingCompleted: boolean;
  scoreSummary: ScoreSummaryItem[];
}

export interface SafeStudentResult {
  questionId: string;
  result: GradingResult;
}

export interface SafeSessionStateResponse {
  snapshot: SessionSnapshot;
  dashboard: InstructorDashboard;
}

export interface StructuredGradingResponse {
  score: number;
  feedback: string;
  improvements: string[];
  weaknesses: string[];
}

export interface StudentHistoryItem {
  questionId: string;
  questionTitle: string;
  questionDescription: string;
  questionImageUrl?: string;
  questionPdfReference?: PdfReference;
  answer: string;
  score: number;
  maxScore: number;
  feedback: string;
  improvements: string[];
  weaknesses: string[];
  submittedAt: string;
  gradedAt: string;
}

export interface StudentHistoryResponse {
  studentId: string;
  summary: {
    totalQuestions: number;
    submittedCount: number;
    averageScore: number;
  };
  history: StudentHistoryItem[];
}
