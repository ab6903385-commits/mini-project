import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  academicYears,
  classroomAvailability,
  classrooms,
  courses,
  departments,
  faculty,
  facultyAvailability,
  notifications,
  semesters,
  studentBatches,
  students,
  subjects,
  timetable,
  timetableChangeRequests,
  timetableSlots,
  users,
} from './src/db/schema.ts';
import { ensureSampleDataSeeded } from './src/db/seed.ts';
import { requireAuth, requireRole, type AuthRequest } from './src/middleware/auth.ts';
import { generateAutomaticTimetable } from './src/scheduling/engine.ts';
import {
  detectAllSystemConflicts,
  validateSlotAllocation,
} from './src/scheduling/conflictDetector.ts';
import { findAvailableClassrooms } from './src/scheduling/classroomAllocator.ts';
import {
  generateReportExcelBuffer,
  generateReportPdfBuffer,
  generateTimetableExcelBuffer,
  generateTimetablePdfBuffer,
} from './src/utils/exporters.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '2mb' }));

// Health check (no DB probe)
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'UniSchedule' });
});

// Helper to parse numeric IDs safely
function parseId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

// Helper for fetching enriched slots for a timetable
async function fetchEnrichedSlots(timetableId: number) {
  return db
    .select({
      id: timetableSlots.id,
      timetableId: timetableSlots.timetableId,
      dayOfWeek: timetableSlots.dayOfWeek,
      slotIndex: timetableSlots.slotIndex,
      startTime: timetableSlots.startTime,
      endTime: timetableSlots.endTime,
      subjectId: timetableSlots.subjectId,
      subjectCode: subjects.code,
      subjectName: subjects.name,
      facultyId: timetableSlots.facultyId,
      facultyName: faculty.fullName,
      classroomId: timetableSlots.classroomId,
      roomNumber: classrooms.roomNumber,
      buildingName: classrooms.buildingName,
      roomCapacity: classrooms.capacity,
      batchId: timetableSlots.batchId,
      batchName: studentBatches.name,
      classType: timetableSlots.classType,
      notes: timetableSlots.notes,
    })
    .from(timetableSlots)
    .leftJoin(subjects, eq(timetableSlots.subjectId, subjects.id))
    .leftJoin(faculty, eq(timetableSlots.facultyId, faculty.id))
    .leftJoin(classrooms, eq(timetableSlots.classroomId, classrooms.id))
    .leftJoin(studentBatches, eq(timetableSlots.batchId, studentBatches.id))
    .where(eq(timetableSlots.timetableId, timetableId));
}

// Current user profile + auto-seed empty database on first authenticated session
app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSampleDataSeeded();
    const user = req.appUser!;
    const [linkedFaculty] = await db
      .select()
      .from(faculty)
      .where(eq(faculty.email, user.email))
      .limit(1);
    const [linkedStudent] = await db
      .select()
      .from(students)
      .where(eq(students.email, user.email))
      .limit(1);

    res.json({
      user,
      linkedFaculty: linkedFaculty ?? null,
      linkedStudent: linkedStudent ?? null,
    });
  } catch (err) {
    console.error('Error in /api/me:', err);
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

// Dashboard Analytics
app.get('/api/dashboard', requireAuth, async (_req: AuthRequest, res) => {
  try {
    await ensureSampleDataSeeded();
    const [
      allStudents,
      allFaculty,
      allRooms,
      allSubjects,
      allDepts,
      allSlots,
      allTimetables,
      allNotifs,
      allRequests,
      conflicts,
    ] = await Promise.all([
      db.select().from(students),
      db.select().from(faculty),
      db.select().from(classrooms),
      db.select().from(subjects),
      db.select().from(departments),
      db
        .select({
          id: timetableSlots.id,
          dayOfWeek: timetableSlots.dayOfWeek,
          classType: timetableSlots.classType,
          classroomId: timetableSlots.classroomId,
          facultyId: timetableSlots.facultyId,
          subjectId: timetableSlots.subjectId,
          departmentId: timetable.departmentId,
          timetableStatus: timetable.status,
        })
        .from(timetableSlots)
        .innerJoin(timetable, eq(timetableSlots.timetableId, timetable.id))
        .where(ne(timetable.status, 'Archived')),
      db.select().from(timetable).orderBy(desc(timetable.createdAt)),
      db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(10),
      db.select().from(timetableChangeRequests).where(eq(timetableChangeRequests.status, 'Pending')),
      detectAllSystemConflicts(),
    ]);

    const classSlots = allSlots.filter(
      (s) => s.classType !== 'Lunch Break' && s.classType !== 'Short Break'
    );

    const occupiedRoomIds = new Set(
      classSlots.map((s) => s.classroomId).filter((id): id is number => id !== null)
    );
    const maintenanceRooms = allRooms.filter((r) => r.status === 'Maintenance').length;
    const occupiedCount = allRooms.filter(
      (r) => r.status !== 'Maintenance' && occupiedRoomIds.has(r.id)
    ).length;
    const availableCount = Math.max(0, allRooms.length - occupiedCount - maintenanceRooms);

    // Classroom occupancy chart data (weekly scheduled hours per room)
    const classroomOccupancy = allRooms.map((r) => {
      const hours = classSlots.filter((s) => s.classroomId === r.id).length;
      const maxWeeklySlots = 30;
      return {
        roomNumber: r.roomNumber,
        roomType: r.roomType,
        hoursBooked: hours,
        capacity: r.capacity,
        utilization: Math.min(100, Math.round((hours / maxWeeklySlots) * 100)),
      };
    });

    // Department-wise stats
    const departmentStats = allDepts.map((d) => ({
      code: d.code,
      name: d.name,
      subjects: allSubjects.filter((s) => s.departmentId === d.id).length,
      faculty: allFaculty.filter((f) => f.departmentId === d.id).length,
      scheduledClasses: classSlots.filter((s) => s.departmentId === d.id).length,
      students: allStudents.filter((st) => st.departmentId === d.id).length,
    }));

    // Day distribution chart
    const daysOrder = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const weeklyDistribution = daysOrder.map((day) => ({
      day: day.slice(0, 3),
      fullDay: day,
      lectures: classSlots.filter((s) => s.dayOfWeek === day && s.classType === 'Lecture').length,
      labs: classSlots.filter((s) => s.dayOfWeek === day && s.classType === 'Lab').length,
      seminars: classSlots.filter((s) => s.dayOfWeek === day && s.classType === 'Seminar').length,
    }));

    res.json({
      stats: {
        totalStudents: allStudents.length,
        totalFaculty: allFaculty.length,
        totalClassrooms: allRooms.length,
        totalSubjects: allSubjects.length,
        totalDepartments: allDepts.length,
        totalScheduledClasses: classSlots.length,
        availableClassrooms: availableCount,
        occupiedClassrooms: occupiedCount,
        maintenanceClassrooms: maintenanceRooms,
        pendingRequests: allRequests.length,
        conflictCount: conflicts.length,
      },
      classroomPie: [
        { name: 'Occupied (Scheduled)', value: occupiedCount, color: '#2563EB' },
        { name: 'Available', value: availableCount, color: '#16A34A' },
        { name: 'Maintenance', value: maintenanceRooms, color: '#D97706' },
      ],
      classroomOccupancy,
      departmentStats,
      weeklyDistribution,
      recentTimetables: allTimetables.slice(0, 5),
      recentNotifications: allNotifs,
      conflicts: conflicts.slice(0, 8),
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    res.status(500).json({ error: 'Failed to load dashboard metrics.' });
  }
});

// ==================== CATALOG / REFERENCE DATA ====================
app.get('/api/meta', requireAuth, async (_req: AuthRequest, res) => {
  try {
    await ensureSampleDataSeeded();
    const [depts, yrs, sems, crs, batches] = await Promise.all([
      db.select().from(departments).orderBy(departments.name),
      db.select().from(academicYears).orderBy(desc(academicYears.isCurrent), academicYears.name),
      db.select().from(semesters).orderBy(semesters.number),
      db.select().from(courses).orderBy(courses.name),
      db.select().from(studentBatches).orderBy(studentBatches.name),
    ]);
    res.json({ departments: depts, academicYears: yrs, semesters: sems, courses: crs, batches });
  } catch (err) {
    console.error('Meta error:', err);
    res.status(500).json({ error: 'Failed to load academic metadata.' });
  }
});

// Departments CRUD
const deptSchema = z.object({
  code: z.string().trim().min(2).max(16),
  name: z.string().trim().min(2).max(120),
  headName: z.string().trim().max(120).optional().default(''),
  building: z.string().trim().max(120).optional().default('Main Block'),
});

app.post('/api/departments', requireAuth, requireRole('admin'), async (req, res) => {
  const parsed = deptSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid department details.' });
  try {
    const [created] = await db.insert(departments).values(parsed.data).returning();
    res.status(201).json(created);
  } catch {
    res.status(409).json({ error: 'Department code already exists.' });
  }
});

app.delete('/api/departments/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  await db.delete(departments).where(eq(departments.id, id));
  res.json({ ok: true });
});

// Courses CRUD
const courseSchema = z.object({
  departmentId: z.number().int().positive(),
  code: z.string().trim().min(2).max(20),
  name: z.string().trim().min(2).max(150),
  durationSemesters: z.number().int().min(1).max(12).default(6),
});

app.post('/api/courses', requireAuth, requireRole('admin'), async (req, res) => {
  const parsed = courseSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid course details.' });
  try {
    const [created] = await db.insert(courses).values(parsed.data).returning();
    res.status(201).json(created);
  } catch {
    res.status(409).json({ error: 'Course code already exists.' });
  }
});

// Student Batches CRUD
const batchSchema = z.object({
  courseId: z.number().int().positive(),
  semesterId: z.number().int().positive(),
  name: z.string().trim().min(2).max(120),
  studentCount: z.number().int().min(1).max(500),
  advisorFacultyId: z.number().int().positive().nullable().optional(),
});

app.post('/api/batches', requireAuth, requireRole('admin'), async (req, res) => {
  const parsed = batchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid batch details.' });
  try {
    const [created] = await db.insert(studentBatches).values(parsed.data).returning();
    res.status(201).json(created);
  } catch {
    res.status(409).json({ error: 'Batch name already exists.' });
  }
});

// ==================== CLASSROOMS ====================
app.get('/api/classrooms', requireAuth, async (_req, res) => {
  try {
    const allRooms = await db.select().from(classrooms).orderBy(classrooms.roomNumber);
    const activeSlots = await db
      .select({ classroomId: timetableSlots.classroomId, classType: timetableSlots.classType })
      .from(timetableSlots)
      .innerJoin(timetable, eq(timetableSlots.timetableId, timetable.id))
      .where(ne(timetable.status, 'Archived'));

    const enriched = allRooms.map((r) => ({
      ...r,
      scheduledHours: activeSlots.filter(
        (s) =>
          s.classroomId === r.id &&
          s.classType !== 'Lunch Break' &&
          s.classType !== 'Short Break'
      ).length,
    }));
    res.json(enriched);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load classrooms.' });
  }
});

const classroomSchema = z.object({
  roomNumber: z.string().trim().min(1).max(40),
  buildingName: z.string().trim().min(1).max(100),
  floor: z.string().trim().min(1).max(40),
  capacity: z.number().int().min(1).max(2000),
  roomType: z.enum([
    'Regular Classroom',
    'Computer Laboratory',
    'Science Laboratory',
    'Seminar Hall',
    'Auditorium',
  ]),
  equipment: z.string().trim().max(300).default('Projector, Whiteboard, AC'),
  status: z.enum(['Available', 'Occupied', 'Maintenance']).default('Available'),
});

app.post('/api/classrooms', requireAuth, requireRole('admin'), async (req, res) => {
  const parsed = classroomSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid classroom details.' });
  try {
    const [created] = await db.insert(classrooms).values(parsed.data).returning();
    res.status(201).json(created);
  } catch {
    res.status(409).json({ error: 'A classroom with this room number already exists.' });
  }
});

app.put('/api/classrooms/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  const parsed = classroomSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid classroom update.' });
  try {
    const [updated] = await db
      .update(classrooms)
      .set(parsed.data)
      .where(eq(classrooms.id, id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Classroom not found' });
    if (parsed.data.status === 'Maintenance') {
      await db.insert(notifications).values({
        targetRole: 'all',
        title: `Room ${updated.roomNumber} unavailable`,
        message: `${updated.roomNumber} (${updated.buildingName}) is now under maintenance.`,
        category: 'classroom',
      });
    }
    res.json(updated);
  } catch {
    res.status(409).json({ error: 'Could not update classroom (duplicate room number?).' });
  }
});

app.delete('/api/classrooms/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  await db.delete(classrooms).where(eq(classrooms.id, id));
  res.json({ ok: true });
});

app.get('/api/classrooms/check-availability', requireAuth, async (req, res) => {
  const dayOfWeek = String(req.query.dayOfWeek || 'Monday');
  const startTime = String(req.query.startTime || '09:00');
  const endTime = String(req.query.endTime || '10:00');
  const minCapacity = req.query.minCapacity ? Number(req.query.minCapacity) : undefined;
  const roomType = req.query.roomType ? String(req.query.roomType) : undefined;

  try {
    const results = await findAvailableClassrooms({
      dayOfWeek,
      startTime,
      endTime,
      minCapacity: Number.isFinite(minCapacity) ? minCapacity : undefined,
      roomType,
    });
    res.json(results);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Availability check failed.' });
  }
});

// ==================== FACULTY ====================
app.get('/api/faculty', requireAuth, async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: faculty.id,
        employeeId: faculty.employeeId,
        fullName: faculty.fullName,
        email: faculty.email,
        departmentId: faculty.departmentId,
        departmentName: departments.name,
        departmentCode: departments.code,
        designation: faculty.designation,
        specialization: faculty.specialization,
        maxHoursPerWeek: faculty.maxHoursPerWeek,
        phone: faculty.phone,
      })
      .from(faculty)
      .leftJoin(departments, eq(faculty.departmentId, departments.id))
      .orderBy(faculty.fullName);

    const activeSlots = await db
      .select({ facultyId: timetableSlots.facultyId, classType: timetableSlots.classType })
      .from(timetableSlots)
      .innerJoin(timetable, eq(timetableSlots.timetableId, timetable.id))
      .where(ne(timetable.status, 'Archived'));

    const allSubjects = await db.select().from(subjects);

    res.json(
      rows.map((f) => ({
        ...f,
        assignedHours: activeSlots.filter(
          (s) =>
            s.facultyId === f.id &&
            s.classType !== 'Lunch Break' &&
            s.classType !== 'Short Break'
        ).length,
        assignedSubjectsCount: allSubjects.filter((s) => s.assignedFacultyId === f.id).length,
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load faculty.' });
  }
});

const facultySchema = z.object({
  employeeId: z.string().trim().min(2).max(40),
  fullName: z.string().trim().min(2).max(120),
  email: z.string().email(),
  departmentId: z.number().int().positive(),
  designation: z.string().trim().min(2).max(80).default('Assistant Professor'),
  specialization: z.string().trim().max(150).default(''),
  maxHoursPerWeek: z.number().int().min(1).max(40).default(20),
  phone: z.string().trim().max(40).default(''),
});

app.post('/api/faculty', requireAuth, requireRole('admin'), async (req, res) => {
  const parsed = facultySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid faculty details.' });
  try {
    const [created] = await db.insert(faculty).values(parsed.data).returning();
    res.status(201).json(created);
  } catch {
    res.status(409).json({ error: 'Employee ID already exists.' });
  }
});

app.put('/api/faculty/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  const parsed = facultySchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid faculty update.' });
  const [updated] = await db
    .update(faculty)
    .set(parsed.data)
    .where(eq(faculty.id, id))
    .returning();
  if (!updated) return res.status(404).json({ error: 'Faculty not found' });
  res.json(updated);
});

app.delete('/api/faculty/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  await db.delete(faculty).where(eq(faculty.id, id));
  res.json({ ok: true });
});

// Faculty Availability
app.get('/api/faculty-availability', requireAuth, async (req, res) => {
  const facultyId = req.query.facultyId ? parseId(String(req.query.facultyId)) : null;
  const rows = facultyId
    ? await db
        .select()
        .from(facultyAvailability)
        .where(eq(facultyAvailability.facultyId, facultyId))
    : await db.select().from(facultyAvailability);
  res.json(rows);
});

app.post('/api/faculty-availability', requireAuth, requireRole('admin', 'faculty'), async (req, res) => {
  const schema = z.object({
    facultyId: z.number().int().positive(),
    dayOfWeek: z.string().min(3),
    timeSlot: z.string().min(5),
    isAvailable: z.boolean(),
    reason: z.string().max(200).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid availability payload.' });
  const [saved] = await db
    .insert(facultyAvailability)
    .values(parsed.data)
    .onConflictDoUpdate({
      target: [
        facultyAvailability.facultyId,
        facultyAvailability.dayOfWeek,
        facultyAvailability.timeSlot,
      ],
      set: { isAvailable: parsed.data.isAvailable, reason: parsed.data.reason },
    })
    .returning();
  res.status(201).json(saved);
});

app.delete('/api/faculty-availability/:id', requireAuth, requireRole('admin', 'faculty'), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  await db.delete(facultyAvailability).where(eq(facultyAvailability.id, id));
  res.json({ ok: true });
});

// ==================== STUDENTS ====================
app.get('/api/students', requireAuth, requireRole('admin', 'faculty'), async (_req, res) => {
  const rows = await db
    .select({
      id: students.id,
      rollNumber: students.rollNumber,
      fullName: students.fullName,
      email: students.email,
      departmentId: students.departmentId,
      departmentCode: departments.code,
      courseId: students.courseId,
      courseCode: courses.code,
      semesterId: students.semesterId,
      semesterNumber: semesters.number,
      batchId: students.batchId,
      batchName: studentBatches.name,
      phone: students.phone,
    })
    .from(students)
    .leftJoin(departments, eq(students.departmentId, departments.id))
    .leftJoin(courses, eq(students.courseId, courses.id))
    .leftJoin(semesters, eq(students.semesterId, semesters.id))
    .leftJoin(studentBatches, eq(students.batchId, studentBatches.id))
    .orderBy(students.rollNumber);
  res.json(rows);
});

const studentSchema = z.object({
  rollNumber: z.string().trim().min(2).max(40),
  fullName: z.string().trim().min(2).max(120),
  email: z.string().email(),
  departmentId: z.number().int().positive(),
  courseId: z.number().int().positive(),
  semesterId: z.number().int().positive(),
  batchId: z.number().int().positive(),
  phone: z.string().trim().max(40).default(''),
});

app.post('/api/students', requireAuth, requireRole('admin'), async (req, res) => {
  const parsed = studentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid student details.' });
  try {
    const [created] = await db.insert(students).values(parsed.data).returning();
    res.status(201).json(created);
  } catch {
    res.status(409).json({ error: 'Roll number already exists.' });
  }
});

app.delete('/api/students/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  await db.delete(students).where(eq(students.id, id));
  res.json({ ok: true });
});

// ==================== SUBJECTS ====================
app.get('/api/subjects', requireAuth, async (_req, res) => {
  const rows = await db
    .select({
      id: subjects.id,
      code: subjects.code,
      name: subjects.name,
      departmentId: subjects.departmentId,
      departmentCode: departments.code,
      courseId: subjects.courseId,
      courseCode: courses.code,
      semesterId: subjects.semesterId,
      semesterNumber: semesters.number,
      subjectType: subjects.subjectType,
      credits: subjects.credits,
      hoursPerWeek: subjects.hoursPerWeek,
      sessionDurationSlots: subjects.sessionDurationSlots,
      assignedFacultyId: subjects.assignedFacultyId,
      facultyName: faculty.fullName,
      requiresLabType: subjects.requiresLabType,
    })
    .from(subjects)
    .leftJoin(departments, eq(subjects.departmentId, departments.id))
    .leftJoin(courses, eq(subjects.courseId, courses.id))
    .leftJoin(semesters, eq(subjects.semesterId, semesters.id))
    .leftJoin(faculty, eq(subjects.assignedFacultyId, faculty.id))
    .orderBy(subjects.code);
  res.json(rows);
});

const subjectSchema = z.object({
  departmentId: z.number().int().positive(),
  courseId: z.number().int().positive(),
  semesterId: z.number().int().positive(),
  code: z.string().trim().min(2).max(30),
  name: z.string().trim().min(2).max(150),
  subjectType: z.enum(['Lecture', 'Lab', 'Seminar']).default('Lecture'),
  credits: z.number().int().min(1).max(10).default(4),
  hoursPerWeek: z.number().int().min(1).max(12).default(4),
  sessionDurationSlots: z.number().int().min(1).max(3).default(1),
  assignedFacultyId: z.number().int().positive().nullable().optional(),
  requiresLabType: z.string().trim().max(80).default(''),
});

app.post('/api/subjects', requireAuth, requireRole('admin'), async (req, res) => {
  const parsed = subjectSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid subject details.' });
  try {
    const [created] = await db.insert(subjects).values(parsed.data).returning();
    res.status(201).json(created);
  } catch {
    res.status(409).json({ error: 'Subject code already exists.' });
  }
});

app.put('/api/subjects/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  const parsed = subjectSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid subject update.' });
  const [updated] = await db
    .update(subjects)
    .set(parsed.data)
    .where(eq(subjects.id, id))
    .returning();
  if (!updated) return res.status(404).json({ error: 'Subject not found' });
  res.json(updated);
});

app.delete('/api/subjects/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  await db.delete(subjects).where(eq(subjects.id, id));
  res.json({ ok: true });
});

// ==================== TIMETABLES ====================
app.get('/api/timetables', requireAuth, async (_req, res) => {
  const rows = await db
    .select({
      id: timetable.id,
      title: timetable.title,
      departmentId: timetable.departmentId,
      departmentName: departments.name,
      departmentCode: departments.code,
      courseId: timetable.courseId,
      courseCode: courses.code,
      semesterId: timetable.semesterId,
      semesterName: semesters.name,
      academicYearId: timetable.academicYearId,
      academicYearName: academicYears.name,
      batchId: timetable.batchId,
      batchName: studentBatches.name,
      studentCount: studentBatches.studentCount,
      status: timetable.status,
      workingDays: timetable.workingDays,
      startHour: timetable.startHour,
      endHour: timetable.endHour,
      slotDurationMinutes: timetable.slotDurationMinutes,
      lunchBreakSlot: timetable.lunchBreakSlot,
      shortBreakSlot: timetable.shortBreakSlot,
      createdAt: timetable.createdAt,
      publishedAt: timetable.publishedAt,
    })
    .from(timetable)
    .leftJoin(departments, eq(timetable.departmentId, departments.id))
    .leftJoin(courses, eq(timetable.courseId, courses.id))
    .leftJoin(semesters, eq(timetable.semesterId, semesters.id))
    .leftJoin(academicYears, eq(timetable.academicYearId, academicYears.id))
    .leftJoin(studentBatches, eq(timetable.batchId, studentBatches.id))
    .orderBy(desc(timetable.createdAt));

  res.json(rows);
});

app.get('/api/timetables/:id', requireAuth, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID' });

  const [tt] = await db
    .select({
      id: timetable.id,
      title: timetable.title,
      departmentId: timetable.departmentId,
      departmentName: departments.name,
      courseCode: courses.code,
      semesterName: semesters.name,
      academicYearName: academicYears.name,
      batchId: timetable.batchId,
      batchName: studentBatches.name,
      studentCount: studentBatches.studentCount,
      status: timetable.status,
      workingDays: timetable.workingDays,
      startHour: timetable.startHour,
      endHour: timetable.endHour,
      slotDurationMinutes: timetable.slotDurationMinutes,
      lunchBreakSlot: timetable.lunchBreakSlot,
      shortBreakSlot: timetable.shortBreakSlot,
      createdAt: timetable.createdAt,
      publishedAt: timetable.publishedAt,
    })
    .from(timetable)
    .leftJoin(departments, eq(timetable.departmentId, departments.id))
    .leftJoin(courses, eq(timetable.courseId, courses.id))
    .leftJoin(semesters, eq(timetable.semesterId, semesters.id))
    .leftJoin(academicYears, eq(timetable.academicYearId, academicYears.id))
    .leftJoin(studentBatches, eq(timetable.batchId, studentBatches.id))
    .where(eq(timetable.id, id))
    .limit(1);

  if (!tt) return res.status(404).json({ error: 'Timetable not found' });
  const slots = await fetchEnrichedSlots(id);
  res.json({ timetable: tt, slots });
});

// Faculty personal schedule view
app.get('/api/schedule/faculty/:facultyId', requireAuth, async (req, res) => {
  const facId = parseId(req.params.facultyId);
  if (!facId) return res.status(400).json({ error: 'Invalid faculty ID' });

  const slots = await db
    .select({
      id: timetableSlots.id,
      timetableId: timetableSlots.timetableId,
      timetableTitle: timetable.title,
      timetableStatus: timetable.status,
      dayOfWeek: timetableSlots.dayOfWeek,
      slotIndex: timetableSlots.slotIndex,
      startTime: timetableSlots.startTime,
      endTime: timetableSlots.endTime,
      subjectId: timetableSlots.subjectId,
      subjectCode: subjects.code,
      subjectName: subjects.name,
      facultyId: timetableSlots.facultyId,
      facultyName: faculty.fullName,
      classroomId: timetableSlots.classroomId,
      roomNumber: classrooms.roomNumber,
      buildingName: classrooms.buildingName,
      batchName: studentBatches.name,
      classType: timetableSlots.classType,
    })
    .from(timetableSlots)
    .innerJoin(timetable, eq(timetableSlots.timetableId, timetable.id))
    .leftJoin(subjects, eq(timetableSlots.subjectId, subjects.id))
    .leftJoin(faculty, eq(timetableSlots.facultyId, faculty.id))
    .leftJoin(classrooms, eq(timetableSlots.classroomId, classrooms.id))
    .leftJoin(studentBatches, eq(timetableSlots.batchId, studentBatches.id))
    .where(
      and(eq(timetableSlots.facultyId, facId), ne(timetable.status, 'Archived'))
    );

  res.json(slots);
});

// Student batch schedule view
app.get('/api/schedule/batch/:batchId', requireAuth, async (req, res) => {
  const batchId = parseId(req.params.batchId);
  if (!batchId) return res.status(400).json({ error: 'Invalid batch ID' });

  const [tt] = await db
    .select()
    .from(timetable)
    .where(and(eq(timetable.batchId, batchId), ne(timetable.status, 'Archived')))
    .orderBy(desc(timetable.publishedAt), desc(timetable.createdAt))
    .limit(1);

  if (!tt) return res.json({ timetable: null, slots: [] });
  const slots = await fetchEnrichedSlots(tt.id);
  res.json({ timetable: tt, slots });
});

// AUTOMATIC TIMETABLE GENERATION
const generateSchema = z.object({
  title: z.string().trim().min(3).max(160),
  departmentId: z.number().int().positive(),
  courseId: z.number().int().positive(),
  semesterId: z.number().int().positive(),
  academicYearId: z.number().int().positive(),
  batchId: z.number().int().positive(),
  subjectIds: z.array(z.number().int().positive()).default([]),
  classroomIds: z.array(z.number().int().positive()).default([]),
  workingDays: z.array(z.string()).min(1).max(6),
  startHour: z.string().regex(/^\d{2}:\d{2}$/),
  endHour: z.string().regex(/^\d{2}:\d{2}$/),
  slotDurationMinutes: z.number().int().min(30).max(120),
  lunchBreakSlot: z.number().int().min(-1).max(11),
  shortBreakSlot: z.number().int().min(-1).max(11).default(-1),
});

app.post('/api/timetables/generate', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  const parsed = generateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please check your scheduling configuration fields.' });
  }
  try {
    const result = await generateAutomaticTimetable({
      ...parsed.data,
      createdByUserId: req.appUser!.id,
    });
    res.status(201).json(result);
  } catch (err: unknown) {
    console.error('Generation error:', err);
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Automatic timetable generation failed.',
    });
  }
});

app.patch('/api/timetables/:id/status', requireAuth, requireRole('admin'), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  const schema = z.object({ status: z.enum(['Draft', 'Published', 'Archived']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid status' });

  const [updated] = await db
    .update(timetable)
    .set({
      status: parsed.data.status,
      publishedAt: parsed.data.status === 'Published' ? new Date() : null,
    })
    .where(eq(timetable.id, id))
    .returning();

  if (!updated) return res.status(404).json({ error: 'Timetable not found' });

  if (parsed.data.status === 'Published') {
    await db.insert(notifications).values({
      targetRole: 'all',
      title: `Timetable Published: ${updated.title}`,
      message: 'The finalized weekly schedule is now available on your dashboard.',
      category: 'published',
    });
  }
  res.json(updated);
});

app.delete('/api/timetables/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  await db.delete(timetable).where(eq(timetable.id, id));
  res.json({ ok: true });
});

// ==================== SLOT VALIDATION & EDITING ====================
const slotValidateSchema = z.object({
  timetableId: z.number().int().positive().optional(),
  excludeSlotId: z.number().int().positive().optional(),
  dayOfWeek: z.string().min(3),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  slotIndex: z.number().int().min(0),
  subjectId: z.number().int().positive().nullable().optional(),
  facultyId: z.number().int().positive().nullable().optional(),
  classroomId: z.number().int().positive().nullable().optional(),
  batchId: z.number().int().positive().nullable().optional(),
  classType: z.string().default('Lecture'),
});

app.post('/api/slots/validate', requireAuth, async (req, res) => {
  const parsed = slotValidateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid slot parameters.' });
  const result = await validateSlotAllocation(parsed.data);
  res.json(result);
});

app.put('/api/slots/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid slot ID' });

  const [existing] = await db
    .select()
    .from(timetableSlots)
    .where(eq(timetableSlots.id, id))
    .limit(1);
  if (!existing) return res.status(404).json({ error: 'Slot not found' });

  const schema = z.object({
    subjectId: z.number().int().positive().nullable().optional(),
    facultyId: z.number().int().positive().nullable().optional(),
    classroomId: z.number().int().positive().nullable().optional(),
    classType: z.enum(['Lecture', 'Lab', 'Seminar', 'Lunch Break', 'Short Break']).optional(),
    notes: z.string().max(250).optional(),
    forceSave: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid slot edit payload.' });

  const nextClassType = parsed.data.classType ?? existing.classType;
  const validation = await validateSlotAllocation({
    timetableId: existing.timetableId,
    excludeSlotId: existing.id,
    dayOfWeek: existing.dayOfWeek,
    startTime: existing.startTime,
    endTime: existing.endTime,
    slotIndex: existing.slotIndex,
    subjectId: parsed.data.subjectId !== undefined ? parsed.data.subjectId : existing.subjectId,
    facultyId: parsed.data.facultyId !== undefined ? parsed.data.facultyId : existing.facultyId,
    classroomId: parsed.data.classroomId !== undefined ? parsed.data.classroomId : existing.classroomId,
    batchId: existing.batchId,
    classType: nextClassType,
  });

  if (!validation.valid && !parsed.data.forceSave) {
    return res.status(409).json({
      error: 'Scheduling conflict detected.',
      validation,
    });
  }

  const [updated] = await db
    .update(timetableSlots)
    .set({
      subjectId: parsed.data.subjectId !== undefined ? parsed.data.subjectId : existing.subjectId,
      facultyId: parsed.data.facultyId !== undefined ? parsed.data.facultyId : existing.facultyId,
      classroomId: parsed.data.classroomId !== undefined ? parsed.data.classroomId : existing.classroomId,
      classType: nextClassType,
      notes: parsed.data.notes !== undefined ? parsed.data.notes : existing.notes,
    })
    .where(eq(timetableSlots.id, id))
    .returning();

  await db.insert(notifications).values({
    targetRole: 'all',
    title: `Lecture updated (${existing.dayOfWeek} ${existing.startTime})`,
    message: `Classroom or assignment was updated for the ${existing.dayOfWeek} ${existing.startTime}–${existing.endTime} slot.`,
    category: 'timing',
  });

  res.json({ slot: updated, validation });
});

app.post('/api/slots', requireAuth, requireRole('admin'), async (req, res) => {
  const schema = z.object({
    timetableId: z.number().int().positive(),
    dayOfWeek: z.string().min(3),
    slotIndex: z.number().int().min(0),
    startTime: z.string().regex(/^\d{2}:\d{2}$/),
    endTime: z.string().regex(/^\d{2}:\d{2}$/),
    subjectId: z.number().int().positive().nullable(),
    facultyId: z.number().int().positive().nullable(),
    classroomId: z.number().int().positive().nullable(),
    batchId: z.number().int().positive(),
    classType: z.enum(['Lecture', 'Lab', 'Seminar', 'Lunch Break', 'Short Break']).default('Lecture'),
    notes: z.string().max(250).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid slot creation data.' });

  const validation = await validateSlotAllocation(parsed.data);
  if (!validation.valid) {
    return res.status(409).json({ error: 'Scheduling conflict detected.', validation });
  }

  try {
    const [created] = await db.insert(timetableSlots).values(parsed.data).returning();
    res.status(201).json({ slot: created, validation });
  } catch {
    res.status(409).json({ error: 'A slot already exists at that day and time.' });
  }
});

app.delete('/api/slots/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  await db.delete(timetableSlots).where(eq(timetableSlots.id, id));
  res.json({ ok: true });
});

// Conflicts API
app.get('/api/conflicts', requireAuth, async (_req, res) => {
  const list = await detectAllSystemConflicts();
  res.json(list);
});

// ==================== NOTIFICATIONS ====================
app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
  const role = req.appUser!.role;
  const all = await db
    .select()
    .from(notifications)
    .orderBy(desc(notifications.createdAt))
    .limit(50);

  const filtered =
    role === 'admin'
      ? all
      : all.filter((n) => n.targetRole === 'all' || n.targetRole === role || n.userId === req.appUser!.id);
  res.json(filtered);
});

app.patch('/api/notifications/:id/read', requireAuth, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  await db.update(notifications).set({ isRead: true }).where(eq(notifications.id, id));
  res.json({ ok: true });
});

app.post('/api/notifications/read-all', requireAuth, async (_req, res) => {
  await db.update(notifications).set({ isRead: true });
  res.json({ ok: true });
});

// ==================== CHANGE REQUESTS ====================
app.get('/api/change-requests', requireAuth, async (req: AuthRequest, res) => {
  const rows = await db
    .select({
      id: timetableChangeRequests.id,
      requestedByUserId: timetableChangeRequests.requestedByUserId,
      requesterName: users.fullName,
      requesterEmail: users.email,
      facultyId: timetableChangeRequests.facultyId,
      facultyName: faculty.fullName,
      timetableSlotId: timetableChangeRequests.timetableSlotId,
      requestType: timetableChangeRequests.requestType,
      preferredDay: timetableChangeRequests.preferredDay,
      preferredTime: timetableChangeRequests.preferredTime,
      preferredClassroomId: timetableChangeRequests.preferredClassroomId,
      reason: timetableChangeRequests.reason,
      status: timetableChangeRequests.status,
      adminNote: timetableChangeRequests.adminNote,
      createdAt: timetableChangeRequests.createdAt,
      resolvedAt: timetableChangeRequests.resolvedAt,
    })
    .from(timetableChangeRequests)
    .leftJoin(users, eq(timetableChangeRequests.requestedByUserId, users.id))
    .leftJoin(faculty, eq(timetableChangeRequests.facultyId, faculty.id))
    .orderBy(desc(timetableChangeRequests.createdAt));

  if (req.appUser!.role === 'admin') {
    return res.json(rows);
  }
  res.json(rows.filter((r) => r.requestedByUserId === req.appUser!.id));
});

app.post('/api/change-requests', requireAuth, async (req: AuthRequest, res) => {
  const schema = z.object({
    facultyId: z.number().int().positive().nullable().optional(),
    timetableSlotId: z.number().int().positive().nullable().optional(),
    requestType: z.enum(['Timing Change', 'Room Change', 'Substitute Faculty', 'Conflict Report']),
    preferredDay: z.string().max(30).default(''),
    preferredTime: z.string().max(40).default(''),
    preferredClassroomId: z.number().int().positive().nullable().optional(),
    reason: z.string().trim().min(5).max(500),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please provide a clear reason (at least 5 characters).' });

  const [created] = await db
    .insert(timetableChangeRequests)
    .values({
      ...parsed.data,
      requestedByUserId: req.appUser!.id,
    })
    .returning();

  await db.insert(notifications).values({
    targetRole: 'admin',
    title: `New ${parsed.data.requestType} request`,
    message: `${req.appUser!.fullName} submitted: "${parsed.data.reason.slice(0, 120)}"`,
    category: 'request',
  });

  res.status(201).json(created);
});

app.patch('/api/change-requests/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  const schema = z.object({
    status: z.enum(['Approved', 'Rejected']),
    adminNote: z.string().max(300).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid resolution status.' });

  const [updated] = await db
    .update(timetableChangeRequests)
    .set({
      status: parsed.data.status,
      adminNote: parsed.data.adminNote,
      resolvedAt: new Date(),
    })
    .where(eq(timetableChangeRequests.id, id))
    .returning();

  if (!updated) return res.status(404).json({ error: 'Request not found' });

  await db.insert(notifications).values({
    userId: updated.requestedByUserId,
    targetRole: 'faculty',
    title: `Request ${parsed.data.status}`,
    message: `Your ${updated.requestType} request was ${parsed.data.status.toLowerCase()}. ${parsed.data.adminNote}`,
    category: 'request',
  });
  res.json(updated);
});

// ==================== USER MANAGEMENT ====================
app.get('/api/users', requireAuth, requireRole('admin'), async (_req, res) => {
  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      role: users.role,
      isActive: users.isActive,
      createdAt: users.createdAt,
    })
    .from(users)
    .orderBy(desc(users.createdAt));
  res.json(rows);
});

app.patch('/api/users/:id/role', requireAuth, requireRole('admin'), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  const schema = z.object({
    role: z.enum(['admin', 'faculty', 'student']),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid role update.' });

  const [updated] = await db
    .update(users)
    .set({
      role: parsed.data.role,
      ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
    })
    .where(eq(users.id, id))
    .returning();
  if (!updated) return res.status(404).json({ error: 'User not found' });
  res.json(updated);
});

// ==================== REPORTS & EXPORTS ====================
async function buildReportData(reportType: string) {
  const [depts, facList, roomList, allSlots, allSubjs] = await Promise.all([
    db.select().from(departments),
    db.select().from(faculty),
    db.select().from(classrooms),
    db
      .select({
        dayOfWeek: timetableSlots.dayOfWeek,
        startTime: timetableSlots.startTime,
        endTime: timetableSlots.endTime,
        facultyId: timetableSlots.facultyId,
        classroomId: timetableSlots.classroomId,
        subjectId: timetableSlots.subjectId,
        classType: timetableSlots.classType,
        departmentId: timetable.departmentId,
      })
      .from(timetableSlots)
      .innerJoin(timetable, eq(timetableSlots.timetableId, timetable.id))
      .where(ne(timetable.status, 'Archived')),
    db.select().from(subjects),
  ]);

  const classSlots = allSlots.filter(
    (s) => s.classType !== 'Lunch Break' && s.classType !== 'Short Break'
  );

  if (reportType === 'faculty') {
    return {
      title: 'Faculty Workload Report',
      headers: ['Employee ID', 'Faculty Name', 'Designation', 'Department', 'Subjects', 'Assigned Hours/Wk', 'Max Hours/Wk', 'Utilization %'],
      rows: facList.map((f) => {
        const dept = depts.find((d) => d.id === f.departmentId);
        const hrs = classSlots.filter((s) => s.facultyId === f.id).length;
        const subCount = allSubjs.filter((s) => s.assignedFacultyId === f.id).length;
        return [
          f.employeeId,
          f.fullName,
          f.designation,
          dept?.code ?? '',
          subCount,
          hrs,
          f.maxHoursPerWeek,
          `${Math.round((hrs / Math.max(1, f.maxHoursPerWeek)) * 100)}%`,
        ];
      }),
    };
  }

  if (reportType === 'classrooms') {
    return {
      title: 'Classroom Utilization & Occupancy Report',
      headers: ['Room No', 'Building', 'Floor', 'Type', 'Capacity', 'Status', 'Scheduled Hours/Wk', 'Weekly Utilization'],
      rows: roomList.map((r) => {
        const hrs = classSlots.filter((s) => s.classroomId === r.id).length;
        return [
          r.roomNumber,
          r.buildingName,
          r.floor,
          r.roomType,
          r.capacity,
          r.status,
          hrs,
          `${Math.min(100, Math.round((hrs / 30) * 100))}%`,
        ];
      }),
    };
  }

  if (reportType === 'conflicts') {
    const conflicts = await detectAllSystemConflicts();
    return {
      title: 'Scheduling Conflict Audit Report',
      headers: ['Type', 'Severity', 'Day', 'Time', 'Affected Timetables', 'Details'],
      rows: conflicts.length
        ? conflicts.map((c) => [
            c.type,
            c.severity.toUpperCase(),
            c.dayOfWeek,
            c.time,
            c.timetableTitles.join('; '),
            c.message,
          ])
        : [['None', 'INFO', '-', '-', '-', 'Zero active scheduling conflicts detected.']],
    };
  }

  // Default: department-wise summary
  return {
    title: 'Department-wise Timetable Summary Report',
    headers: ['Dept Code', 'Department Name', 'Head of Dept', 'Building', 'Subjects', 'Faculty', 'Scheduled Classes/Wk'],
    rows: depts.map((d) => [
      d.code,
      d.name,
      d.headName,
      d.building,
      allSubjs.filter((s) => s.departmentId === d.id).length,
      facList.filter((f) => f.departmentId === d.id).length,
      classSlots.filter((s) => s.departmentId === d.id).length,
    ]),
  };
}

app.get('/api/reports/summary', requireAuth, async (req, res) => {
  const type = String(req.query.type || 'departments');
  const data = await buildReportData(type);
  res.json(data);
});

app.get('/api/reports/export/pdf', requireAuth, async (req, res) => {
  try {
    const type = String(req.query.type || 'departments');
    const data = await buildReportData(type);
    const pdf = await generateReportPdfBuffer(data.title, data.headers, data.rows);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="unischedule-${type}-report.pdf"`);
    res.send(pdf);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'PDF generation failed.' });
  }
});

app.get('/api/reports/export/excel', requireAuth, async (req, res) => {
  try {
    const type = String(req.query.type || 'departments');
    const data = await buildReportData(type);
    const xlsx = await generateReportExcelBuffer(data.title, data.headers, data.rows);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="unischedule-${type}-report.xlsx"`);
    res.send(xlsx);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Excel generation failed.' });
  }
});

app.get('/api/timetables/:id/export/pdf', requireAuth, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  try {
    const [tt] = await db
      .select({
        title: timetable.title,
        workingDays: timetable.workingDays,
        batchName: studentBatches.name,
        deptName: departments.name,
        yearName: academicYears.name,
      })
      .from(timetable)
      .leftJoin(studentBatches, eq(timetable.batchId, studentBatches.id))
      .leftJoin(departments, eq(timetable.departmentId, departments.id))
      .leftJoin(academicYears, eq(timetable.academicYearId, academicYears.id))
      .where(eq(timetable.id, id))
      .limit(1);
    if (!tt) return res.status(404).json({ error: 'Timetable not found' });

    const slots = await fetchEnrichedSlots(id);
    const days = tt.workingDays.split(',').filter(Boolean);
    const pdf = await generateTimetablePdfBuffer(
      tt.title,
      `${tt.deptName ?? ''} · ${tt.batchName ?? ''} · ${tt.yearName ?? ''}`,
      days,
      slots
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="timetable-${id}.pdf"`);
    res.send(pdf);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to export timetable PDF.' });
  }
});

app.get('/api/timetables/:id/export/excel', requireAuth, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  try {
    const [tt] = await db
      .select({
        title: timetable.title,
        workingDays: timetable.workingDays,
        batchName: studentBatches.name,
        deptName: departments.name,
        yearName: academicYears.name,
      })
      .from(timetable)
      .leftJoin(studentBatches, eq(timetable.batchId, studentBatches.id))
      .leftJoin(departments, eq(timetable.departmentId, departments.id))
      .leftJoin(academicYears, eq(timetable.academicYearId, academicYears.id))
      .where(eq(timetable.id, id))
      .limit(1);
    if (!tt) return res.status(404).json({ error: 'Timetable not found' });

    const slots = await fetchEnrichedSlots(id);
    const days = tt.workingDays.split(',').filter(Boolean);
    const xlsx = await generateTimetableExcelBuffer(
      tt.title,
      `${tt.deptName ?? ''} · ${tt.batchName ?? ''} · ${tt.yearName ?? ''}`,
      days,
      slots
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="timetable-${id}.xlsx"`);
    res.send(xlsx);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to export timetable Excel.' });
  }
});

// Keep SQL referenced cleanly (no unused import lint error)
void sql;

async function startServer() {
  const PORT = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`UniSchedule server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
