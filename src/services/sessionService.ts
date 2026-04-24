import { createInitialSessionState } from "../models/sessionState";
import { AuthenticatedUser } from "../types/auth";
import {
  GradingResult,
  InstructorDashboard,
  Question,
  QuestionSummary,
  SafeSessionStateResponse,
  ScoreSummaryItem,
  StudentHistoryResponse,
  SessionSnapshot,
  SessionState,
  SessionStatus,
  Submission
} from "../types/lecture";

const sanitizePlainText = (value: string, maxLength: number): string =>
  value
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/[<>]/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .trim()
    .slice(0, maxLength);

export class SessionService {
  private state: SessionState = createInitialSessionState();

  private getVisibleQuestion(): Question | null {
    const currentQuestion = this.getCurrentQuestion();
    if (currentQuestion) {
      return currentQuestion;
    }

    if (this.state.status === "waiting" && this.state.questions.length > 0) {
      return this.state.questions[0] ?? null;
    }

    return null;
  }

  public getStatus(): SessionStatus {
    return this.state.status;
  }

  public getCurrentQuestion(): Question | null {
    if (this.state.currentQuestionIndex < 0 || this.state.currentQuestionIndex >= this.state.questions.length) {
      return null;
    }

    return this.state.questions[this.state.currentQuestionIndex] ?? null;
  }

  public setInstructorSocket(socketId: string): void {
    this.state.instructorSocketId = socketId;
  }

  public clearInstructorSocket(socketId: string): void {
    if (this.state.instructorSocketId === socketId) {
      this.state.instructorSocketId = null;
    }
  }

  public connectStudent(auth: AuthenticatedUser, socketId: string): void {
    if (auth.role !== "student" || !auth.studentId || !auth.name) {
      throw new Error("Invalid student auth context");
    }

    this.state.students[auth.userId] = {
      userId: auth.userId,
      studentId: sanitizePlainText(auth.studentId, 64),
      name: sanitizePlainText(auth.name, 80),
      socketId,
      connected: true,
      submitted: this.getCurrentQuestion()
        ? Boolean(this.state.submissions[this.getCurrentQuestion()!.id]?.[auth.userId])
        : false
    };
  }

  public disconnectStudentBySocketId(socketId: string): void {
    const student = Object.values(this.state.students).find((item) => item.socketId === socketId);
    if (!student) {
      return;
    }

    student.connected = false;
    student.socketId = null;
  }

  public setQuestions(questions: Question[]): void {
    this.state.questions = questions.map((question) => ({
      ...question,
      title: sanitizePlainText(question.title, 200),
      description: sanitizePlainText(question.description, 3000),
      imageUrl: question.imageUrl ? sanitizePlainText(question.imageUrl, 500) : undefined,
      topic: question.topic ? sanitizePlainText(question.topic, 100) : undefined,
      questionType: question.questionType ? sanitizePlainText(question.questionType, 100) : undefined,
      givenCode: question.givenCode ? sanitizePlainText(question.givenCode, 5000) : undefined,
      solutionCode: question.solutionCode ? sanitizePlainText(question.solutionCode, 5000) : undefined,
      explanation: question.explanation ? sanitizePlainText(question.explanation, 3000) : undefined,
      expectedAnswer: question.expectedAnswer
        ? sanitizePlainText(question.expectedAnswer, 3000)
        : undefined,
      rubric: question.rubric ? sanitizePlainText(question.rubric, 3000) : undefined,
      pdfReference: question.pdfReference
        ? {
            title: sanitizePlainText(question.pdfReference.title, 200),
            fileUrl: sanitizePlainText(question.pdfReference.fileUrl, 500),
            page: question.pdfReference.page,
            section: question.pdfReference.section
              ? sanitizePlainText(question.pdfReference.section, 200)
              : undefined,
            keywords: question.pdfReference.keywords?.map((keyword) => sanitizePlainText(keyword, 80))
          }
        : undefined
    }));
    this.state.currentQuestionIndex = -1;
    this.state.status = "waiting";
    this.state.submissions = {};
    this.state.results = {};
    this.resetCurrentSubmissionFlags();
  }

  public startQuestion(questionId: string): QuestionSummary {
    const index = this.state.questions.findIndex((question) => question.id === questionId);
    if (index === -1) {
      throw new Error("Question not found");
    }

    this.state.currentQuestionIndex = index;
    this.state.status = "answering";
    this.resetCurrentSubmissionFlags();

    return this.getQuestionSummary();
  }

  public submitAnswer(auth: AuthenticatedUser, questionId: string, answer: string): Submission {
    if (auth.role !== "student" || !auth.studentId) {
      throw new Error("Invalid student auth context");
    }

    const currentQuestion = this.getCurrentQuestion();
    if (!currentQuestion || currentQuestion.id !== questionId) {
      throw new Error("Question mismatch");
    }

    if (this.state.submissions[questionId]?.[auth.userId]) {
      throw new Error("Already submitted");
    }

    const sanitizedAnswer = sanitizePlainText(answer, 3000);
    if (!sanitizedAnswer) {
      throw new Error("Answer is empty");
    }

    const submission: Submission = {
      userId: auth.userId,
      studentId: auth.studentId,
      answer: sanitizedAnswer,
      submittedAt: new Date().toISOString()
    };

    if (!this.state.submissions[questionId]) {
      this.state.submissions[questionId] = {};
    }

    this.state.submissions[questionId][auth.userId] = submission;

    const student = this.state.students[auth.userId];
    if (student) {
      student.submitted = true;
    }

    return submission;
  }

  public markGrading(): void {
    this.state.status = "grading";
  }

  public markResult(): void {
    this.state.status = "result";
  }

  public saveResult(questionId: string, userId: string, result: GradingResult): void {
    if (!this.state.results[questionId]) {
      this.state.results[questionId] = {};
    }

    this.state.results[questionId][userId] = result;
  }

  public getSubmissionSocketTargets(questionId: string): Submission[] {
    return Object.values(this.state.submissions[questionId] ?? {});
  }

  public getStudentSocketId(userId: string): string | null {
    return this.state.students[userId]?.socketId ?? null;
  }

  public getConnectedStudents(): Array<{ userId: string; studentId: string; socketId: string }> {
    return Object.values(this.state.students)
      .filter((student) => student.connected && typeof student.socketId === "string" && student.socketId.length > 0)
      .map((student) => ({
        userId: student.userId,
        studentId: student.studentId,
        socketId: student.socketId as string
      }));
  }

  public getStudentResult(questionId: string, userId: string): GradingResult | null {
    return this.state.results[questionId]?.[userId] ?? null;
  }

  public areAllConnectedStudentsSubmitted(): boolean {
    const currentQuestion = this.getCurrentQuestion();
    if (!currentQuestion) {
      return false;
    }

    const connectedStudents = Object.values(this.state.students).filter((student) => student.connected);
    if (connectedStudents.length === 0) {
      return false;
    }

    return connectedStudents.every((student) =>
      Boolean(this.state.submissions[currentQuestion.id]?.[student.userId])
    );
  }

  public nextQuestion(): QuestionSummary {
    if (this.state.currentQuestionIndex + 1 >= this.state.questions.length) {
      this.state.currentQuestionIndex = -1;
      this.state.status = "finished";
      this.resetCurrentSubmissionFlags();
      return this.getQuestionSummary();
    }

    this.state.currentQuestionIndex += 1;
    this.state.status = "answering";
    this.resetCurrentSubmissionFlags();
    return this.getQuestionSummary();
  }

  public resetSession(): QuestionSummary {
    const currentStudents = this.state.students;
    this.state = createInitialSessionState();
    this.state.students = Object.fromEntries(
      Object.entries(currentStudents).map(([userId, student]) => [
        userId,
        {
          ...student,
          submitted: false
        }
      ])
    );
    return this.getQuestionSummary();
  }

  public getQuestionSummary(): QuestionSummary {
    return {
      question: this.getVisibleQuestion(),
      questionIndex: this.state.currentQuestionIndex,
      totalQuestions: this.state.questions.length,
      status: this.state.status
    };
  }

  public getScoreSummary(questionId: string): ScoreSummaryItem[] {
    const question = this.state.questions.find((item) => item.id === questionId);
    if (!question) {
      return [];
    }

    return Object.entries(this.state.results[questionId] ?? {}).map(([userId, result]) => {
      const student = this.state.students[userId];
      return {
        userId,
        studentId: student?.studentId ?? "",
        name: student?.name ?? "",
        score: result.score,
        maxScore: 100
      };
    });
  }

  public getSnapshot(): SessionSnapshot {
    const currentQuestion = this.getVisibleQuestion();
    const connectedStudents = Object.values(this.state.students).filter((student) => student.connected);
    const submittedStudents = currentQuestion
      ? Object.keys(this.state.submissions[currentQuestion.id] ?? {}).length
      : 0;

    return {
      status: this.state.status,
      currentQuestion,
      questionIndex: this.state.currentQuestionIndex,
      totalQuestions: this.state.questions.length,
      totalStudents: Object.keys(this.state.students).length,
      connectedStudents: connectedStudents.length,
      submittedStudents,
      allSubmitted: this.areAllConnectedStudentsSubmitted()
    };
  }

  public getInstructorDashboard(): InstructorDashboard {
    const currentQuestion = this.getVisibleQuestion();
    const questionId = currentQuestion?.id;
    const students = Object.values(this.state.students);
    const submittedIds = questionId ? new Set(Object.keys(this.state.submissions[questionId] ?? {})) : new Set<string>();

    const submittedStudentList = students
      .filter((student) => submittedIds.has(student.userId))
      .map((student) => ({
        studentId: student.studentId,
        name: student.name
      }));

    const pendingStudents = students
      .filter((student) => student.connected && !submittedIds.has(student.userId))
      .map((student) => ({
        studentId: student.studentId,
        name: student.name
      }));

    const gradingCompleted = questionId
      ? submittedStudentList.length > 0 &&
        submittedStudentList.every((student) => {
          const owner = students.find((item) => item.studentId === student.studentId);
          return owner ? Boolean(this.state.results[questionId]?.[owner.userId]) : false;
        })
      : false;

    return {
      status: this.state.status,
      currentQuestion,
      totalStudents: students.length,
      connectedStudents: students.filter((student) => student.connected).length,
      submittedStudents: submittedStudentList.length,
      pendingStudents,
      submittedStudentList,
      allSubmitted: this.areAllConnectedStudentsSubmitted(),
      gradingCompleted,
      scoreSummary: questionId ? this.getScoreSummary(questionId) : []
    };
  }

  public getSafeStateResponse(): SafeSessionStateResponse {
    return {
      snapshot: this.getSnapshot(),
      dashboard: this.getInstructorDashboard()
    };
  }

  public getStudentHistory(userId: string): StudentHistoryResponse {
    const student = this.state.students[userId];
    if (!student) {
      throw new Error("Student not found");
    }

    const history = this.state.questions.flatMap((question) => {
      const submission = this.state.submissions[question.id]?.[userId];
      const result = this.state.results[question.id]?.[userId];

      if (!submission || !result) {
        return [];
      }

      return [
        {
          questionId: question.id,
          questionTitle: question.title,
          questionDescription: question.description,
          questionImageUrl: question.imageUrl,
          questionPdfReference: question.pdfReference,
          answer: submission.answer,
          score: result.score,
          maxScore: 100,
          feedback: result.feedback,
          improvements: result.improvements,
          weaknesses: result.weaknesses,
          submittedAt: submission.submittedAt,
          gradedAt: result.gradedAt
        }
      ];
    });

    const averageScore =
      history.length > 0
        ? Number((history.reduce((total, item) => total + item.score, 0) / history.length).toFixed(2))
        : 0;

    return {
      studentId: student.studentId,
      summary: {
        totalQuestions: this.state.questions.length,
        submittedCount: history.length,
        averageScore
      },
      history
    };
  }

  public requireStatus(allowed: SessionStatus[]): void {
    if (!allowed.includes(this.state.status)) {
      throw new Error(`Invalid session status: ${this.state.status}`);
    }
  }

  private resetCurrentSubmissionFlags(): void {
    Object.values(this.state.students).forEach((student) => {
      student.submitted = false;
    });
  }
}
