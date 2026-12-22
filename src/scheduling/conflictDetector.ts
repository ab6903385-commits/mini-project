import { and, eq, ne } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  classroomAvailability,
  classrooms,
  faculty,
  facultyAvailability,
  studentBatches,
  subjects,
  timetable,
  timetableSlots,
} from '../db/schema.ts';

export interface ConflictItem {
  type:
    | 'FACULTY_CONFLICT'
    | 'CLASSROOM_CONFLICT'
    | 'BATCH_CONFLICT'
    | 'CAPACITY_EXCEEDED'
    | 'ROOM_TYPE_MISMATCH'
    | 'FACULTY_UNAVAILABLE'
    | 'CLASSROOM_UNAVAILABLE'
    | 'CLASSROOM_MAINTENANCE';
  severity: 'error' | 'warning';
  message: string;
}

export interface AlternativeClassroom {
  id: number;
  roomNumber: string;
  buildingName: string;
  capacity: number;
  roomType: string;
  fitScore: number;
}

export interface SlotValidationInput {
  timetableId?: number;
  excludeSlotId?: number;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  slotIndex: number;
  subjectId?: number | null;
  facultyId?: number | null;
  classroomId?: number | null;
  batchId?: number | null;
  classType: string;
}

export interface SlotValidationResult {
  valid: boolean;
  conflicts: ConflictItem[];
  suggestedClassrooms: AlternativeClassroom[];
}

export function timesOverlap(startA: string, endA: string, startB: string, endB: string): boolean {
  return startA < endB && startB < endA;
}

export async function validateSlotAllocation(
  input: SlotValidationInput
): Promise<SlotValidationResult> {
  const conflicts: ConflictItem[] = [];

  if (input.classType === 'Lunch Break' || input.classType === 'Short Break') {
    return { valid: true, conflicts: [], suggestedClassrooms: [] };
  }

  const timeRange = `${input.startTime}-${input.endTime}`;

  // Fetch active/draft/published slots on the same day across all non-archived timetables
  const daySlots = await db
    .select({
      slotId: timetableSlots.id,
      timetableId: timetableSlots.timetableId,
      timetableTitle: timetable.title,
      timetableStatus: timetable.status,
      startTime: timetableSlots.startTime,
      endTime: timetableSlots.endTime,
      facultyId: timetableSlots.facultyId,
      classroomId: timetableSlots.classroomId,
      batchId: timetableSlots.batchId,
      subjectId: timetableSlots.subjectId,
      classType: timetableSlots.classType,
    })
    .from(timetableSlots)
    .innerJoin(timetable, eq(timetableSlots.timetableId, timetable.id))
    .where(
      and(
        eq(timetableSlots.dayOfWeek, input.dayOfWeek),
        ne(timetable.status, 'Archived')
      )
    );

  const overlapping = daySlots.filter(
    (s) =>
      s.slotId !== input.excludeSlotId &&
      s.classType !== 'Lunch Break' &&
      s.classType !== 'Short Break' &&
      timesOverlap(input.startTime, input.endTime, s.startTime, s.endTime)
  );

  // Check faculty conflict
  if (input.facultyId) {
    const facConflict = overlapping.find((s) => s.facultyId === input.facultyId);
    if (facConflict) {
      conflicts.push({
        type: 'FACULTY_CONFLICT',
        severity: 'error',
        message: `Faculty member is already scheduled in "${facConflict.timetableTitle}" (${facConflict.startTime}–${facConflict.endTime}).`,
      });
    }

    const facBlocks = await db
      .select()
      .from(facultyAvailability)
      .where(
        and(
          eq(facultyAvailability.facultyId, input.facultyId),
          eq(facultyAvailability.dayOfWeek, input.dayOfWeek),
          eq(facultyAvailability.isAvailable, false)
        )
      );
    const blocked = facBlocks.find((b) => b.timeSlot === timeRange);
    if (blocked) {
      conflicts.push({
        type: 'FACULTY_UNAVAILABLE',
        severity: 'error',
        message: `Faculty marked unavailable on ${input.dayOfWeek} at ${timeRange}${blocked.reason ? ` (${blocked.reason})` : ''}.`,
      });
    }
  }

  // Check batch conflict
  if (input.batchId) {
    const batchConflict = overlapping.find((s) => s.batchId === input.batchId);
    if (batchConflict) {
      conflicts.push({
        type: 'BATCH_CONFLICT',
        severity: 'error',
        message: `Student batch already has a scheduled class at ${batchConflict.startTime}–${batchConflict.endTime}.`,
      });
    }
  }

  // Load classroom, batch, subject details
  const [room] = input.classroomId
    ? await db.select().from(classrooms).where(eq(classrooms.id, input.classroomId)).limit(1)
    : [];
  const [batch] = input.batchId
    ? await db.select().from(studentBatches).where(eq(studentBatches.id, input.batchId)).limit(1)
    : [];
  const [subject] = input.subjectId
    ? await db.select().from(subjects).where(eq(subjects.id, input.subjectId)).limit(1)
    : [];

  if (input.classroomId && room) {
    if (room.status === 'Maintenance') {
      conflicts.push({
        type: 'CLASSROOM_MAINTENANCE',
        severity: 'error',
        message: `Classroom ${room.roomNumber} is currently under maintenance.`,
      });
    }

    const roomConflict = overlapping.find((s) => s.classroomId === input.classroomId);
    if (roomConflict) {
      conflicts.push({
        type: 'CLASSROOM_CONFLICT',
        severity: 'error',
        message: `Classroom ${room.roomNumber} is already booked by "${roomConflict.timetableTitle}" (${roomConflict.startTime}–${roomConflict.endTime}).`,
      });
    }

    const roomBlocks = await db
      .select()
      .from(classroomAvailability)
      .where(
        and(
          eq(classroomAvailability.classroomId, input.classroomId),
          eq(classroomAvailability.dayOfWeek, input.dayOfWeek),
          eq(classroomAvailability.isAvailable, false)
        )
      );
    const rBlocked = roomBlocks.find((b) => b.timeSlot === timeRange);
    if (rBlocked) {
      conflicts.push({
        type: 'CLASSROOM_UNAVAILABLE',
        severity: 'error',
        message: `Classroom ${room.roomNumber} is blocked on ${input.dayOfWeek} at ${timeRange}${rBlocked.reason ? ` (${rBlocked.reason})` : ''}.`,
      });
    }

    if (batch && room.capacity < batch.studentCount) {
      conflicts.push({
        type: 'CAPACITY_EXCEEDED',
        severity: 'error',
        message: `Classroom ${room.roomNumber} holds ${room.capacity} seats, fewer than batch size of ${batch.studentCount}.`,
      });
    }

    if (subject) {
      const requiredType = subject.requiresLabType || (subject.subjectType === 'Lab' ? 'Computer Laboratory' : '');
      if (requiredType && room.roomType !== requiredType) {
        conflicts.push({
          type: 'ROOM_TYPE_MISMATCH',
          severity: 'warning',
          message: `Subject "${subject.name}" requires ${requiredType}, but ${room.roomNumber} is a ${room.roomType}.`,
        });
      }
    }
  }

  // Suggest alternative classrooms that are free, adequate capacity, and matching type
  const allRooms = await db.select().from(classrooms);
  const busyRoomIds = new Set(
    overlapping.map((s) => s.classroomId).filter((id): id is number => id !== null)
  );
  const allRoomBlocks = await db
    .select()
    .from(classroomAvailability)
    .where(
      and(
        eq(classroomAvailability.dayOfWeek, input.dayOfWeek),
        eq(classroomAvailability.timeSlot, timeRange),
        eq(classroomAvailability.isAvailable, false)
      )
    );
  for (const b of allRoomBlocks) busyRoomIds.add(b.classroomId);

  const requiredCapacity = batch?.studentCount ?? 0;
  const preferredType =
    subject?.requiresLabType ||
    (input.classType === 'Lab'
      ? 'Computer Laboratory'
      : input.classType === 'Seminar'
        ? 'Seminar Hall'
        : 'Regular Classroom');

  const suggestedClassrooms: AlternativeClassroom[] = allRooms
    .filter(
      (r) =>
        r.id !== input.classroomId &&
        r.status !== 'Maintenance' &&
        !busyRoomIds.has(r.id) &&
        r.capacity >= requiredCapacity
    )
    .map((r) => {
      const typeScore = r.roomType === preferredType ? 100 : r.roomType === 'Regular Classroom' && input.classType === 'Lecture' ? 80 : 30;
      const wastePenalty = Math.max(0, r.capacity - requiredCapacity);
      return {
        id: r.id,
        roomNumber: r.roomNumber,
        buildingName: r.buildingName,
        capacity: r.capacity,
        roomType: r.roomType,
        fitScore: typeScore - wastePenalty * 0.2,
      };
    })
    .sort((a, b) => b.fitScore - a.fitScore)
    .slice(0, 5);

  const hasError = conflicts.some((c) => c.severity === 'error');
  return {
    valid: !hasError,
    conflicts,
    suggestedClassrooms,
  };
}

export async function detectAllSystemConflicts() {
  const activeSlots = await db
    .select({
      slotId: timetableSlots.id,
      timetableId: timetableSlots.timetableId,
      timetableTitle: timetable.title,
      dayOfWeek: timetableSlots.dayOfWeek,
      startTime: timetableSlots.startTime,
      endTime: timetableSlots.endTime,
      slotIndex: timetableSlots.slotIndex,
      subjectId: timetableSlots.subjectId,
      subjectName: subjects.name,
      subjectCode: subjects.code,
      facultyId: timetableSlots.facultyId,
      facultyName: faculty.fullName,
      classroomId: timetableSlots.classroomId,
      roomNumber: classrooms.roomNumber,
      roomCapacity: classrooms.capacity,
      batchId: timetableSlots.batchId,
      batchName: studentBatches.name,
      studentCount: studentBatches.studentCount,
      classType: timetableSlots.classType,
    })
    .from(timetableSlots)
    .innerJoin(timetable, eq(timetableSlots.timetableId, timetable.id))
    .leftJoin(subjects, eq(timetableSlots.subjectId, subjects.id))
    .leftJoin(faculty, eq(timetableSlots.facultyId, faculty.id))
    .leftJoin(classrooms, eq(timetableSlots.classroomId, classrooms.id))
    .leftJoin(studentBatches, eq(timetableSlots.batchId, studentBatches.id))
    .where(ne(timetable.status, 'Archived'));

  const results: Array<{
    id: string;
    type: string;
    severity: 'error' | 'warning';
    dayOfWeek: string;
    time: string;
    message: string;
    timetableTitles: string[];
  }> = [];

  const nonBreak = activeSlots.filter(
    (s) => s.classType !== 'Lunch Break' && s.classType !== 'Short Break'
  );

  for (let i = 0; i < nonBreak.length; i++) {
    const a = nonBreak[i];
    if (a.roomCapacity !== null && a.studentCount !== null && a.roomCapacity < a.studentCount) {
      results.push({
        id: `cap-${a.slotId}`,
        type: 'Capacity Exceeded',
        severity: 'error',
        dayOfWeek: a.dayOfWeek,
        time: `${a.startTime}–${a.endTime}`,
        message: `${a.roomNumber} (${a.roomCapacity} seats) is smaller than ${a.batchName} (${a.studentCount} students) for ${a.subjectCode ?? 'class'}.`,
        timetableTitles: [a.timetableTitle],
      });
    }

    for (let j = i + 1; j < nonBreak.length; j++) {
      const b = nonBreak[j];
      if (a.dayOfWeek !== b.dayOfWeek) continue;
      if (!timesOverlap(a.startTime, a.endTime, b.startTime, b.endTime)) continue;

      if (a.facultyId && a.facultyId === b.facultyId) {
        results.push({
          id: `fac-${a.slotId}-${b.slotId}`,
          type: 'Faculty Overlap',
          severity: 'error',
          dayOfWeek: a.dayOfWeek,
          time: `${a.startTime}–${a.endTime}`,
          message: `${a.facultyName} is assigned to both ${a.subjectCode} (${a.timetableTitle}) and ${b.subjectCode} (${b.timetableTitle}).`,
          timetableTitles: [a.timetableTitle, b.timetableTitle],
        });
      }

      if (a.classroomId && a.classroomId === b.classroomId) {
        results.push({
          id: `room-${a.slotId}-${b.slotId}`,
          type: 'Classroom Overlap',
          severity: 'error',
          dayOfWeek: a.dayOfWeek,
          time: `${a.startTime}–${a.endTime}`,
          message: `Room ${a.roomNumber} is double-booked by ${a.timetableTitle} and ${b.timetableTitle}.`,
          timetableTitles: [a.timetableTitle, b.timetableTitle],
        });
      }

      if (a.batchId && a.batchId === b.batchId && a.timetableId !== b.timetableId) {
        results.push({
          id: `batch-${a.slotId}-${b.slotId}`,
          type: 'Batch Overlap',
          severity: 'error',
          dayOfWeek: a.dayOfWeek,
          time: `${a.startTime}–${a.endTime}`,
          message: `${a.batchName} has overlapping sessions in ${a.timetableTitle} and ${b.timetableTitle}.`,
          timetableTitles: [a.timetableTitle, b.timetableTitle],
        });
      }
    }
  }

  return results;
}
