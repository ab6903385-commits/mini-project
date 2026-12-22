import { and, eq, ne } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  classroomAvailability,
  classrooms,
  timetable,
  timetableSlots,
} from '../db/schema.ts';
import { timesOverlap } from './conflictDetector.ts';

export interface RoomAvailabilityQuery {
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  minCapacity?: number;
  roomType?: string;
}

export async function findAvailableClassrooms(query: RoomAvailabilityQuery) {
  const allRooms = await db.select().from(classrooms);
  const timeRange = `${query.startTime}-${query.endTime}`;

  const activeSlots = await db
    .select({
      classroomId: timetableSlots.classroomId,
      startTime: timetableSlots.startTime,
      endTime: timetableSlots.endTime,
      timetableTitle: timetable.title,
      classType: timetableSlots.classType,
    })
    .from(timetableSlots)
    .innerJoin(timetable, eq(timetableSlots.timetableId, timetable.id))
    .where(
      and(
        eq(timetableSlots.dayOfWeek, query.dayOfWeek),
        ne(timetable.status, 'Archived')
      )
    );

  const blocks = await db
    .select()
    .from(classroomAvailability)
    .where(
      and(
        eq(classroomAvailability.dayOfWeek, query.dayOfWeek),
        eq(classroomAvailability.timeSlot, timeRange),
        eq(classroomAvailability.isAvailable, false)
      )
    );

  const blockedMap = new Map<number, string>();
  for (const b of blocks) blockedMap.set(b.classroomId, b.reason || 'Reserved');

  const occupiedMap = new Map<number, string>();
  for (const s of activeSlots) {
    if (
      s.classroomId &&
      s.classType !== 'Lunch Break' &&
      s.classType !== 'Short Break' &&
      timesOverlap(query.startTime, query.endTime, s.startTime, s.endTime)
    ) {
      occupiedMap.set(s.classroomId, s.timetableTitle);
    }
  }

  return allRooms
    .filter((room) => {
      if (query.minCapacity && room.capacity < query.minCapacity) return false;
      if (query.roomType && query.roomType !== 'All' && room.roomType !== query.roomType) return false;
      return true;
    })
    .map((room) => {
      const occupiedBy = occupiedMap.get(room.id) ?? null;
      const blockedReason = blockedMap.get(room.id) ?? null;
      const isAvailable =
        room.status !== 'Maintenance' && !occupiedBy && !blockedReason;

      return {
        ...room,
        isAvailableForSlot: isAvailable,
        availabilityNote:
          room.status === 'Maintenance'
            ? 'Under maintenance'
            : blockedReason
              ? `Blocked: ${blockedReason}`
              : occupiedBy
                ? `Booked: ${occupiedBy}`
                : 'Free for allocation',
        wasteSeats: query.minCapacity ? Math.max(0, room.capacity - query.minCapacity) : 0,
      };
    })
    .sort((a, b) => {
      if (a.isAvailableForSlot !== b.isAvailableForSlot) return a.isAvailableForSlot ? -1 : 1;
      return a.wasteSeats - b.wasteSeats || a.capacity - b.capacity;
    });
}
