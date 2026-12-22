import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. departments
export const departments = pgTable('departments', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  headName: text('head_name').notNull().default(''),
  building: text('building').notNull().default('Main Block'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. academic_years
export const academicYears = pgTable('academic_years', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(), // e.g. "2026-2027"
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  isCurrent: boolean('is_current').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. semesters
export const semesters = pgTable(
  'semesters',
  {
    id: serial('id').primaryKey(),
    academicYearId: integer('academic_year_id')
      .references(() => academicYears.id, { onDelete: 'cascade' })
      .notNull(),
    number: integer('number').notNull(),
    name: text('name').notNull(), // e.g. "Semester 5 (Odd)"
    startDate: text('start_date').notNull(),
    endDate: text('end_date').notNull(),
    isCurrent: boolean('is_current').notNull().default(false),
  },
  (table) => [
    uniqueIndex('semesters_year_number_idx').on(table.academicYearId, table.number),
  ]
);

// 4. courses
export const courses = pgTable('courses', {
  id: serial('id').primaryKey(),
  departmentId: integer('department_id')
    .references(() => departments.id, { onDelete: 'cascade' })
    .notNull(),
  code: text('code').notNull().unique(), // e.g. "BCA"
  name: text('name').notNull(), // e.g. "Bachelor of Computer Applications"
  durationSemesters: integer('duration_semesters').notNull().default(6),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 5. users
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase Auth UID
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default('University User'),
  role: text('role').notNull().default('student'), // 'admin' | 'faculty' | 'student'
  departmentId: integer('department_id').references(() => departments.id, {
    onDelete: 'set null',
  }),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 6. faculty
export const faculty = pgTable('faculty', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  employeeId: text('employee_id').notNull().unique(),
  fullName: text('full_name').notNull(),
  email: text('email').notNull(),
  departmentId: integer('department_id')
    .references(() => departments.id, { onDelete: 'cascade' })
    .notNull(),
  designation: text('designation').notNull().default('Assistant Professor'),
  specialization: text('specialization').notNull().default(''),
  maxHoursPerWeek: integer('max_hours_per_week').notNull().default(20),
  phone: text('phone').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 7. student_batches
export const studentBatches = pgTable('student_batches', {
  id: serial('id').primaryKey(),
  courseId: integer('course_id')
    .references(() => courses.id, { onDelete: 'cascade' })
    .notNull(),
  semesterId: integer('semester_id')
    .references(() => semesters.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull().unique(), // e.g. "BCA Sem 5 - Section A"
  studentCount: integer('student_count').notNull().default(45),
  advisorFacultyId: integer('advisor_faculty_id').references(() => faculty.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 8. students
export const students = pgTable('students', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  rollNumber: text('roll_number').notNull().unique(),
  fullName: text('full_name').notNull(),
  email: text('email').notNull(),
  departmentId: integer('department_id')
    .references(() => departments.id, { onDelete: 'cascade' })
    .notNull(),
  courseId: integer('course_id')
    .references(() => courses.id, { onDelete: 'cascade' })
    .notNull(),
  semesterId: integer('semester_id')
    .references(() => semesters.id, { onDelete: 'cascade' })
    .notNull(),
  batchId: integer('batch_id')
    .references(() => studentBatches.id, { onDelete: 'cascade' })
    .notNull(),
  phone: text('phone').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 9. subjects
export const subjects = pgTable('subjects', {
  id: serial('id').primaryKey(),
  departmentId: integer('department_id')
    .references(() => departments.id, { onDelete: 'cascade' })
    .notNull(),
  courseId: integer('course_id')
    .references(() => courses.id, { onDelete: 'cascade' })
    .notNull(),
  semesterId: integer('semester_id')
    .references(() => semesters.id, { onDelete: 'cascade' })
    .notNull(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  subjectType: text('subject_type').notNull().default('Lecture'), // 'Lecture' | 'Lab' | 'Seminar'
  credits: integer('credits').notNull().default(4),
  hoursPerWeek: integer('hours_per_week').notNull().default(4),
  sessionDurationSlots: integer('session_duration_slots').notNull().default(1), // 2 for labs
  assignedFacultyId: integer('assigned_faculty_id').references(() => faculty.id, {
    onDelete: 'set null',
  }),
  requiresLabType: text('requires_lab_type').notNull().default(''), // e.g. 'Computer Laboratory'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 10. classrooms
export const classrooms = pgTable('classrooms', {
  id: serial('id').primaryKey(),
  roomNumber: text('room_number').notNull().unique(),
  buildingName: text('building_name').notNull(),
  floor: text('floor').notNull(),
  capacity: integer('capacity').notNull(),
  roomType: text('room_type').notNull().default('Regular Classroom'), // 'Regular Classroom' | 'Computer Laboratory' | 'Science Laboratory' | 'Seminar Hall' | 'Auditorium'
  equipment: text('equipment').notNull().default('Projector, Whiteboard, AC'),
  status: text('status').notNull().default('Available'), // 'Available' | 'Occupied' | 'Maintenance'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 11. faculty_availability
export const facultyAvailability = pgTable(
  'faculty_availability',
  {
    id: serial('id').primaryKey(),
    facultyId: integer('faculty_id')
      .references(() => faculty.id, { onDelete: 'cascade' })
      .notNull(),
    dayOfWeek: text('day_of_week').notNull(),
    timeSlot: text('time_slot').notNull(), // e.g. "09:00-10:00"
    isAvailable: boolean('is_available').notNull().default(true),
    reason: text('reason').notNull().default(''),
  },
  (table) => [
    uniqueIndex('faculty_avail_unique_idx').on(
      table.facultyId,
      table.dayOfWeek,
      table.timeSlot
    ),
  ]
);

// 12. classroom_availability
export const classroomAvailability = pgTable(
  'classroom_availability',
  {
    id: serial('id').primaryKey(),
    classroomId: integer('classroom_id')
      .references(() => classrooms.id, { onDelete: 'cascade' })
      .notNull(),
    dayOfWeek: text('day_of_week').notNull(),
    timeSlot: text('time_slot').notNull(),
    isAvailable: boolean('is_available').notNull().default(true),
    reason: text('reason').notNull().default(''),
  },
  (table) => [
    uniqueIndex('classroom_avail_unique_idx').on(
      table.classroomId,
      table.dayOfWeek,
      table.timeSlot
    ),
  ]
);

// 13. timetable
export const timetable = pgTable('timetable', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  departmentId: integer('department_id')
    .references(() => departments.id, { onDelete: 'cascade' })
    .notNull(),
  courseId: integer('course_id')
    .references(() => courses.id, { onDelete: 'cascade' })
    .notNull(),
  semesterId: integer('semester_id')
    .references(() => semesters.id, { onDelete: 'cascade' })
    .notNull(),
  academicYearId: integer('academic_year_id')
    .references(() => academicYears.id, { onDelete: 'cascade' })
    .notNull(),
  batchId: integer('batch_id')
    .references(() => studentBatches.id, { onDelete: 'cascade' })
    .notNull(),
  status: text('status').notNull().default('Draft'), // 'Draft' | 'Published' | 'Archived'
  workingDays: text('working_days').notNull().default('Monday,Tuesday,Wednesday,Thursday,Friday,Saturday'),
  startHour: text('start_hour').notNull().default('09:00'),
  endHour: text('end_hour').notNull().default('16:00'),
  slotDurationMinutes: integer('slot_duration_minutes').notNull().default(60),
  lunchBreakSlot: integer('lunch_break_slot').notNull().default(3), // 0-indexed slot reserved for lunch
  shortBreakSlot: integer('short_break_slot').notNull().default(-1), // optional short break
  createdByUserId: integer('created_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  publishedAt: timestamp('published_at'),
});

// 14. timetable_slots
export const timetableSlots = pgTable(
  'timetable_slots',
  {
    id: serial('id').primaryKey(),
    timetableId: integer('timetable_id')
      .references(() => timetable.id, { onDelete: 'cascade' })
      .notNull(),
    dayOfWeek: text('day_of_week').notNull(),
    slotIndex: integer('slot_index').notNull(),
    startTime: text('start_time').notNull(),
    endTime: text('end_time').notNull(),
    subjectId: integer('subject_id').references(() => subjects.id, {
      onDelete: 'set null',
    }),
    facultyId: integer('faculty_id').references(() => faculty.id, {
      onDelete: 'set null',
    }),
    classroomId: integer('classroom_id').references(() => classrooms.id, {
      onDelete: 'set null',
    }),
    batchId: integer('batch_id').references(() => studentBatches.id, {
      onDelete: 'cascade',
    }),
    classType: text('class_type').notNull().default('Lecture'), // 'Lecture' | 'Lab' | 'Seminar' | 'Lunch Break' | 'Short Break'
    notes: text('notes').notNull().default(''),
  },
  (table) => [
    uniqueIndex('timetable_day_slot_idx').on(
      table.timetableId,
      table.dayOfWeek,
      table.slotIndex
    ),
    index('slot_faculty_time_idx').on(table.facultyId, table.dayOfWeek, table.startTime),
    index('slot_room_time_idx').on(table.classroomId, table.dayOfWeek, table.startTime),
  ]
);

// 15. notifications
export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  targetRole: text('target_role').notNull().default('all'), // 'all' | 'admin' | 'faculty' | 'student'
  title: text('title').notNull(),
  message: text('message').notNull(),
  category: text('category').notNull().default('published'), // 'published' | 'classroom' | 'timing' | 'faculty' | 'conflict' | 'request'
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 16. timetable_change_requests
export const timetableChangeRequests = pgTable('timetable_change_requests', {
  id: serial('id').primaryKey(),
  requestedByUserId: integer('requested_by_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  facultyId: integer('faculty_id').references(() => faculty.id, {
    onDelete: 'set null',
  }),
  timetableSlotId: integer('timetable_slot_id').references(() => timetableSlots.id, {
    onDelete: 'set null',
  }),
  requestType: text('request_type').notNull().default('Timing Change'), // 'Timing Change' | 'Room Change' | 'Substitute Faculty' | 'Conflict Report'
  preferredDay: text('preferred_day').notNull().default(''),
  preferredTime: text('preferred_time').notNull().default(''),
  preferredClassroomId: integer('preferred_classroom_id').references(() => classrooms.id, {
    onDelete: 'set null',
  }),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('Pending'), // 'Pending' | 'Approved' | 'Rejected'
  adminNote: text('admin_note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at'),
});

// Relations
export const departmentsRelations = relations(departments, ({ many }) => ({
  courses: many(courses),
  faculty: many(faculty),
  students: many(students),
  subjects: many(subjects),
}));

export const timetableRelations = relations(timetable, ({ many, one }) => ({
  slots: many(timetableSlots),
  department: one(departments, {
    fields: [timetable.departmentId],
    references: [departments.id],
  }),
  batch: one(studentBatches, {
    fields: [timetable.batchId],
    references: [studentBatches.id],
  }),
}));

export const timetableSlotsRelations = relations(timetableSlots, ({ one }) => ({
  timetable: one(timetable, {
    fields: [timetableSlots.timetableId],
    references: [timetable.id],
  }),
  subject: one(subjects, {
    fields: [timetableSlots.subjectId],
    references: [subjects.id],
  }),
  faculty: one(faculty, {
    fields: [timetableSlots.facultyId],
    references: [faculty.id],
  }),
  classroom: one(classrooms, {
    fields: [timetableSlots.classroomId],
    references: [classrooms.id],
  }),
}));
