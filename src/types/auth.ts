export type UserRole = "instructor" | "student";

export interface AuthTokenPayload {
  userId: string;
  role: UserRole;
  studentId?: string;
  name?: string;
}

export interface AuthenticatedUser {
  userId: string;
  role: UserRole;
  studentId?: string;
  name?: string;
}

export interface DevInstructorLoginRequest {
  password: string;
}

export interface DevStudentLoginRequest {
  userId: string;
  studentId: string;
  name: string;
}

export interface AuthTokenResponse {
  accessToken: string;
  user: AuthenticatedUser;
}
