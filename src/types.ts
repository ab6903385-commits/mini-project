export type AppRole = 'admin' | 'faculty' | 'student';

export interface AppUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: AppRole;
  departmentId: number | null;
  isActive: boolean;
}

export interface Department {
  id: number;
  code: string;
  name: string;
  headName: string;
  building: string;
}

export interface AcademicYear {
  id: number;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
}

export interface Semester {
  id: number;
  academicYearId: number;
  number: number;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
}

export interface Course {
  id: number;
  departmentId: number;
  code: string;
  name: string;
  durationSemesters: number;
}

export interface StudentBatch {
  id: number;
  courseId: number;
  semesterId: number;
  name: string;
  studentCount: number;
  advisorFacultyId: number | null;
}

export interface Classroom {
  id: number;
  roomNumber: string;
  buildingName: string;
  floor: string;
  capacity: number;
  roomType: 'Regular Classroom' | 'Computer Laboratory' | 'Science Laboratory' | 'Seminar Hall' | 'Auditorium';
  equipment: string;
  status: 'Available' | 'Occupied' | 'Maintenance';
  scheduledHours?: number;
}

export interface FacultyRecord {
  id: number;
  employeeId: string;
  fullName: string;
  email: string;
  departmentId: number;
  departmentName?: string | null;
  departmentCode?: string | null;
  designation: string;
  specialization: string;
  maxHoursPerWeek: number;
  phone: string;
  assignedHours?: number;
  assignedSubjectsCount?: number;
}

export interface StudentRecord {
  id: number;
  rollNumber: string;
  fullName: string;
  email: string;
  departmentId: number;
  departmentCode?: string | null;
  courseId: number;
  courseCode?: string | null;
  semesterId: number;
  semesterNumber?: number | null;
  batchId: number;
  batchName?: string | null;
  phone: string;
}

export interface SubjectRecord {
  id: number;
  code: string;
  name: string;
  departmentId: number;
  departmentCode?: string | null;
  courseId: number;
  courseCode?: string | null;
  semesterId: number;
  semesterNumber?: number | null;
  subjectType: 'Lecture' | 'Lab' | 'Seminar';
  credits: number;
  hoursPerWeek: number;
  sessionDurationSlots: number;
  assignedFacultyId: number | null;
  facultyName?: string | null;
  requiresLabType: string;
}

export interface TimetableSummary {
  id: number;
  title: string;
  departmentId: number;
  departmentName?: string | null;
  departmentCode?: string | null;
  courseId?: number;
  courseCode?: string | null;
  semesterId?: number;
  semesterName?: string | null;
  academicYearId?: number;
  academicYearName?: string | null;
  batchId: number;
  batchName?: string | null;
  studentCount?: number | null;
  status: 'Draft' | 'Published' | 'Archived';
  workingDays: string;
  startHour: string;
  endHour: string;
  slotDurationMinutes: number;
  lunchBreakSlot: number;
  shortBreakSlot: number;
  createdAt: string;
  publishedAt?: string | null;
}

export interface TimetableSlot {
  id: number;
  timetableId: number;
  timetableTitle?: string;
  dayOfWeek: string;
  slotIndex: number;
  startTime: string;
  endTime: string;
  subjectId: number | null;
  subjectCode?: string | null;
  subjectName?: string | null;
  facultyId: number | null;
  facultyName?: string | null;
  classroomId: number | null;
  roomNumber?: string | null;
  buildingName?: string | null;
  roomCapacity?: number | null;
  batchId: number | null;
  batchName?: string | null;
  classType: string;
  notes?: string;
}

export interface NotificationItem {
  id: number;
  targetRole: string;
  title: string;
  message: string;
  category: string;
  isRead: boolean;
  createdAt: string;
}

export interface ChangeRequestItem {
  id: number;
  requestedByUserId: number;
  requesterName?: string | null;
  requesterEmail?: string | null;
  facultyId: number | null;
  facultyName?: string | null;
  timetableSlotId: number | null;
  requestType: string;
  preferredDay: string;
  preferredTime: string;
  preferredClassroomId: number | null;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  adminNote: string;
  createdAt: string;
  resolvedAt?: string | null;
}

export interface AcademicMeta {
  departments: Department[];
  academicYears: AcademicYear[];
  semesters: Semester[];
  courses: Course[];
  batches: StudentBatch[];
}

export type ActivePage =
  | 'dashboard'
  | 'generate'
  | 'timetables'
  | 'classrooms'
  | 'academics'
  | 'requests'
  | 'notifications'
  | 'reports';
