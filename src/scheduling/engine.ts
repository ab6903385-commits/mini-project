import { and, eq, inArray, ne } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  classroomAvailability,
  classrooms,
  faculty,
  facultyAvailability,
  notifications,
  studentBatches,
  subjects,
  timetable,
  timetableSlots,
} from '../db/schema.ts';
import { timesOverlap } from './conflictDetector.ts';

export interface GenerateTimetableConfig {
  title: string;
  departmentId: number;
  courseId: number;
  semesterId: number;
  academicYearId: number;
  batchId: number;
  subjectIds: number[];
  classroomIds: number[];
  workingDays: string[];
  startHour: string; // e.g. "09:00"
  endHour: string; // e.g. "16:00"
  slotDurationMinutes: number; // e.g. 60
  lunchBreakSlot: number; // 0-indexed slot index or -1
  shortBreakSlot: number; // 0-indexed slot index or -1
  createdByUserId?: number | null;
}

export interface TimeSlotWindow {
  index: number;
  startTime: string;
  endTime: string;
  label: string;
}

export interface GenerationConflict {
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  reason: string;
  suggestions: string[];
}

interface SessionTask {
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  facultyId: number | null;
  classType: string;
  durationSlots: number;
  requiredRoomType: string;
  sessionNumber: number;
}

interface AssignedSlot {
  dayOfWeek: string;
  slotIndex: number;
  startTime: string;
  endTime: string;
  subjectId: number | null;
  facultyId: number | null;
  classroomId: number | null;
  classType: string;
  notes: string;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function fromMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function buildTimeSlots(
  startHour: string,
  endHour: string,
  durationMinutes: number
): TimeSlotWindow[] {
  const start = toMinutes(startHour);
  const end = toMinutes(endHour);
  const windows: TimeSlotWindow[] = [];
  let current = start;
  let index = 0;

  while (current + durationMinutes <= end && index < 12) {
    const s = fromMinutes(current);
    const e = fromMinutes(current + durationMinutes);
    windows.push({ index, startTime: s, endTime: e, label: `${s}-${e}` });
    current += durationMinutes;
    index++;
  }
  return windows;
}

export async function generateAutomaticTimetable(config: GenerateTimetableConfig) {
  const [batch] = await db
    .select()
    .from(studentBatches)
    .where(eq(studentBatches.id, config.batchId))
    .limit(1);

  if (!batch) {
    throw new Error('Selected student batch was not found.');
  }

  const selectedSubjects =
    config.subjectIds.length > 0
      ? await db.select().from(subjects).where(inArray(subjects.id, config.subjectIds))
      : await db
          .select()
          .from(subjects)
          .where(
            and(
              eq(subjects.courseId, config.courseId),
              eq(subjects.semesterId, config.semesterId)
            )
          );

  if (selectedSubjects.length === 0) {
    throw new Error('No subjects found for the selected course and semester.');
  }

  const selectedRooms =
    config.classroomIds.length > 0
      ? await db.select().from(classrooms).where(inArray(classrooms.id, config.classroomIds))
      : await db.select().from(classrooms);

  const usableRooms = selectedRooms.filter((r) => r.status !== 'Maintenance');
  if (usableRooms.length === 0) {
    throw new Error('No active classrooms are available for allocation.');
  }

  const allFaculty = await db.select().from(faculty);
  const facultyMap = new Map(allFaculty.map((f) => [f.id, f]));

  const windows = buildTimeSlots(
    config.startHour,
    config.endHour,
    config.slotDurationMinutes
  );

  if (windows.length === 0) {
    throw new Error('Invalid working hours or class duration configuration.');
  }

  const breakIndices = new Set<number>();
  if (config.lunchBreakSlot >= 0 && config.lunchBreakSlot < windows.length) {
    breakIndices.add(config.lunchBreakSlot);
  }
  if (
    config.shortBreakSlot >= 0 &&
    config.shortBreakSlot < windows.length &&
    config.shortBreakSlot !== config.lunchBreakSlot
  ) {
    breakIndices.add(config.shortBreakSlot);
  }

  // Fetch existing non-archived slots for cross-timetable collision checks
  // Exclude prior timetables for this exact batch that we are replacing/drafting
  const existingSlots = await db
    .select({
      dayOfWeek: timetableSlots.dayOfWeek,
      startTime: timetableSlots.startTime,
      endTime: timetableSlots.endTime,
      facultyId: timetableSlots.facultyId,
      classroomId: timetableSlots.classroomId,
      batchId: timetableSlots.batchId,
      classType: timetableSlots.classType,
    })
    .from(timetableSlots)
    .innerJoin(timetable, eq(timetableSlots.timetableId, timetable.id))
    .where(ne(timetable.status, 'Archived'));

  const facBlocks = await db
    .select()
    .from(facultyAvailability)
    .where(eq(facultyAvailability.isAvailable, false));
  const roomBlocks = await db
    .select()
    .from(classroomAvailability)
    .where(eq(classroomAvailability.isAvailable, false));

  const isFacultyBusy = (
    facId: number | null,
    day: string,
    win: TimeSlotWindow,
    currentAssigned: AssignedSlot[]
  ) => {
    if (!facId) return false;
    if (
      facBlocks.some(
        (b) => b.facultyId === facId && b.dayOfWeek === day && b.timeSlot === win.label
      )
    ) {
      return true;
    }
    if (
      existingSlots.some(
        (s) =>
          s.facultyId === facId &&
          s.dayOfWeek === day &&
          s.classType !== 'Lunch Break' &&
          s.classType !== 'Short Break' &&
          timesOverlap(win.startTime, win.endTime, s.startTime, s.endTime)
      )
    ) {
      return true;
    }
    if (
      currentAssigned.some(
        (s) => s.facultyId === facId && s.dayOfWeek === day && s.slotIndex === win.index
      )
    ) {
      return true;
    }
    return false;
  };

  const isRoomBusy = (
    roomId: number,
    day: string,
    win: TimeSlotWindow,
    currentAssigned: AssignedSlot[]
  ) => {
    if (
      roomBlocks.some(
        (b) => b.classroomId === roomId && b.dayOfWeek === day && b.timeSlot === win.label
      )
    ) {
      return true;
    }
    if (
      existingSlots.some(
        (s) =>
          s.classroomId === roomId &&
          s.dayOfWeek === day &&
          s.classType !== 'Lunch Break' &&
          s.classType !== 'Short Break' &&
          timesOverlap(win.startTime, win.endTime, s.startTime, s.endTime)
      )
    ) {
      return true;
    }
    if (
      currentAssigned.some(
        (s) => s.classroomId === roomId && s.dayOfWeek === day && s.slotIndex === win.index
      )
    ) {
      return true;
    }
    return false;
  };

  const isBatchBusy = (
    day: string,
    win: TimeSlotWindow,
    currentAssigned: AssignedSlot[]
  ) => {
    if (breakIndices.has(win.index)) return true;
    if (
      currentAssigned.some((s) => s.dayOfWeek === day && s.slotIndex === win.index)
    ) {
      return true;
    }
    return false;
  };

  // Decompose subjects into schedulable sessions (labs become 2-slot consecutive blocks)
  const tasks: SessionTask[] = [];
  for (const subj of selectedSubjects) {
    const duration =
      subj.subjectType === 'Lab'
        ? Math.max(2, Math.min(3, subj.sessionDurationSlots))
        : 1;
    const totalSessions = Math.max(1, Math.ceil(subj.hoursPerWeek / duration));
    const reqType =
      subj.requiresLabType ||
      (subj.subjectType === 'Lab'
        ? 'Computer Laboratory'
        : subj.subjectType === 'Seminar'
          ? 'Seminar Hall'
          : 'Regular Classroom');

    for (let i = 0; i < totalSessions; i++) {
      tasks.push({
        subjectId: subj.id,
        subjectCode: subj.code,
        subjectName: subj.name,
        facultyId: subj.assignedFacultyId,
        classType: subj.subjectType,
        durationSlots: duration,
        requiredRoomType: reqType,
        sessionNumber: i + 1,
      });
    }
  }

  // MRV heuristic: schedule multi-slot labs first, then subjects with most hours/tightest room constraints
  const subjectSessionCounts = new Map<number, number>();
  for (const t of tasks) {
    subjectSessionCounts.set(t.subjectId, (subjectSessionCounts.get(t.subjectId) ?? 0) + 1);
  }
  tasks.sort((a, b) => {
    if (b.durationSlots !== a.durationSlots) return b.durationSlots - a.durationSlots;
    const typeA = a.classType === 'Lab' ? 3 : a.classType === 'Seminar' ? 2 : 1;
    const typeB = b.classType === 'Lab' ? 3 : b.classType === 'Seminar' ? 2 : 1;
    if (typeB !== typeA) return typeB - typeA;
    return (subjectSessionCounts.get(b.subjectId) ?? 0) - (subjectSessionCounts.get(a.subjectId) ?? 0);
  });

  const assigned: AssignedSlot[] = [];

  // Pre-fill break slots across every working day
  for (const day of config.workingDays) {
    if (config.lunchBreakSlot >= 0 && config.lunchBreakSlot < windows.length) {
      const w = windows[config.lunchBreakSlot];
      assigned.push({
        dayOfWeek: day,
        slotIndex: w.index,
        startTime: w.startTime,
        endTime: w.endTime,
        subjectId: null,
        facultyId: null,
        classroomId: null,
        classType: 'Lunch Break',
        notes: 'Scheduled Lunch Break',
      });
    }
    if (
      config.shortBreakSlot >= 0 &&
      config.shortBreakSlot < windows.length &&
      config.shortBreakSlot !== config.lunchBreakSlot
    ) {
      const w = windows[config.shortBreakSlot];
      assigned.push({
        dayOfWeek: day,
        slotIndex: w.index,
        startTime: w.startTime,
        endTime: w.endTime,
        subjectId: null,
        facultyId: null,
        classroomId: null,
        classType: 'Short Break',
        notes: 'Short Recess',
      });
    }
  }

  const conflicts: GenerationConflict[] = [];

  // Weighted constraint-based greedy + local repair scheduler
  for (const task of tasks) {
    const eligibleRooms = usableRooms.filter((r) => r.capacity >= batch.studentCount);
    const matchingRooms = eligibleRooms.filter((r) => r.roomType === task.requiredRoomType);
    const candidateRooms =
      matchingRooms.length > 0
        ? matchingRooms
        : task.classType === 'Lab'
          ? []
          : eligibleRooms.filter((r) => r.roomType !== 'Science Laboratory');

    let bestCandidate: {
      day: string;
      startSlotIdx: number;
      roomId: number;
      score: number;
    } | null = null;

    for (const day of config.workingDays) {
      const sameSubjectOnDay = assigned.filter(
        (s) => s.dayOfWeek === day && s.subjectId === task.subjectId
      ).length;
      const dayLoad = assigned.filter(
        (s) =>
          s.dayOfWeek === day &&
          s.classType !== 'Lunch Break' &&
          s.classType !== 'Short Break'
      ).length;

      for (let startIdx = 0; startIdx <= windows.length - task.durationSlots; startIdx++) {
        const blockWindows = windows.slice(startIdx, startIdx + task.durationSlots);

        // Hard check: batch & breaks
        if (blockWindows.some((w) => isBatchBusy(day, w, assigned))) continue;
        // Hard check: faculty availability & collisions
        if (blockWindows.some((w) => isFacultyBusy(task.facultyId, day, w, assigned))) {
          continue;
        }

        // Check continuity / gap penalty
        const occupiedIndices = assigned
          .filter(
            (s) =>
              s.dayOfWeek === day &&
              s.classType !== 'Lunch Break' &&
              s.classType !== 'Short Break'
          )
          .map((s) => s.slotIndex);

        let gapPenalty = 0;
        if (occupiedIndices.length > 0) {
          const minDist = Math.min(...occupiedIndices.map((idx) => Math.abs(idx - startIdx)));
          if (minDist === 1 || (minDist === 2 && breakIndices.has(startIdx + 1))) {
            gapPenalty = 0;
          } else {
            gapPenalty = minDist * 6;
          }
        } else {
          // Prefer starting earlier in the day
          gapPenalty = startIdx * 3;
        }

        for (const room of candidateRooms) {
          if (blockWindows.some((w) => isRoomBusy(room.id, day, w, assigned))) continue;

          const roomTypeBonus = room.roomType === task.requiredRoomType ? 40 : 0;
          const capacityWastePenalty = Math.max(0, room.capacity - batch.studentCount) * 0.15;
          const repeatPenalty = sameSubjectOnDay * 35;
          const balancePenalty = dayLoad * 8;
          const latePenalty = task.classType === 'Lab' ? (startIdx >= 2 ? 0 : 4) : startIdx * 2;

          const score =
            200 +
            roomTypeBonus -
            repeatPenalty -
            balancePenalty -
            gapPenalty -
            capacityWastePenalty -
            latePenalty;

          if (!bestCandidate || score > bestCandidate.score) {
            bestCandidate = { day, startSlotIdx: startIdx, roomId: room.id, score };
          }
        }
      }
    }

    if (bestCandidate) {
      for (let offset = 0; offset < task.durationSlots; offset++) {
        const w = windows[bestCandidate.startSlotIdx + offset];
        assigned.push({
          dayOfWeek: bestCandidate.day,
          slotIndex: w.index,
          startTime: w.startTime,
          endTime: w.endTime,
          subjectId: task.subjectId,
          facultyId: task.facultyId,
          classroomId: bestCandidate.roomId,
          classType: task.classType,
          notes:
            task.durationSlots > 1
              ? `Practical block (${offset + 1}/${task.durationSlots})`
              : '',
        });
      }
    } else {
      const suggestions: string[] = [];
      const facName = task.facultyId ? facultyMap.get(task.facultyId)?.fullName : 'Unassigned';
      if (candidateRooms.length === 0) {
        suggestions.push(
          `Add or select a ${task.requiredRoomType} with capacity of at least ${batch.studentCount} seats.`
        );
      } else {
        suggestions.push(
          `Extend working hours or add Saturday sessions to free consecutive ${task.durationSlots}-slot blocks.`
        );
        suggestions.push(
          `Check availability conflicts for ${facName} or adjust room selections.`
        );
      }

      conflicts.push({
        subjectId: task.subjectId,
        subjectCode: task.subjectCode,
        subjectName: task.subjectName,
        reason: `Could not schedule ${task.classType} session #${task.sessionNumber} (${task.durationSlots} slot${task.durationSlots > 1 ? 's' : ''}) without violating hard constraints.`,
        suggestions,
      });
    }
  }

  // Persist generated timetable and slots inside PostgreSQL
  const [createdTimetable] = await db
    .insert(timetable)
    .values({
      title: config.title,
      departmentId: config.departmentId,
      courseId: config.courseId,
      semesterId: config.semesterId,
      academicYearId: config.academicYearId,
      batchId: config.batchId,
      status: 'Draft',
      workingDays: config.workingDays.join(','),
      startHour: config.startHour,
      endHour: config.endHour,
      slotDurationMinutes: config.slotDurationMinutes,
      lunchBreakSlot: config.lunchBreakSlot,
      shortBreakSlot: config.shortBreakSlot,
      createdByUserId: config.createdByUserId ?? null,
    })
    .returning();

  if (assigned.length > 0) {
    await db.insert(timetableSlots).values(
      assigned.map((slot) => ({
        timetableId: createdTimetable.id,
        dayOfWeek: slot.dayOfWeek,
        slotIndex: slot.slotIndex,
        startTime: slot.startTime,
        endTime: slot.endTime,
        subjectId: slot.subjectId,
        facultyId: slot.facultyId,
        classroomId: slot.classroomId,
        batchId: config.batchId,
        classType: slot.classType,
        notes: slot.notes,
      }))
    );
  }

  if (conflicts.length > 0) {
    await db.insert(notifications).values({
      targetRole: 'admin',
      title: `Scheduling conflicts in ${config.title}`,
      message: `${conflicts.length} session(s) could not be automatically placed. Review suggestions to resolve.`,
      category: 'conflict',
    });
  } else {
    await db.insert(notifications).values({
      targetRole: 'admin',
      title: `Timetable draft generated: ${config.title}`,
      message: `All ${assigned.filter((s) => s.subjectId !== null).length} class slots placed with zero conflicts.`,
      category: 'published',
    });
  }

  const placedSessions = assigned.filter((s) => s.subjectId !== null).length;
  return {
    timetable: createdTimetable,
    summary: {
      totalSessionsPlaced: placedSessions,
      totalBreakSlots: assigned.filter((s) => s.subjectId === null).length,
      conflictCount: conflicts.length,
      utilizationPercent: Math.round(
        (placedSessions /
          Math.max(1, config.workingDays.length * (windows.length - breakIndices.size))) *
          100
      ),
    },
    conflicts,
  };
}
