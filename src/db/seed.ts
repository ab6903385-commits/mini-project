import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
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
} from './schema.ts';
import { generateAutomaticTimetable } from '../scheduling/engine.ts';

let seedInFlight: Promise<boolean> | null = null;

export async function ensureSampleDataSeeded(): Promise<boolean> {
  if (seedInFlight) return seedInFlight;

  seedInFlight = (async () => {
    try {
      const [{ value: deptCount }] = await db.select({ value: count() }).from(departments);
      if (deptCount > 0) return false;

      console.log('Seeding initial academic sample records into Cloud SQL...');

      // 1. Academic Year
      const [ay] = await db
        .insert(academicYears)
        .values({
          name: '2026-2027',
          startDate: '2026-07-15',
          endDate: '2027-05-30',
          isCurrent: true,
        })
        .onConflictDoNothing()
        .returning();

      const activeAy =
        ay ?? (await db.select().from(academicYears).where(eq(academicYears.name, '2026-2027')))[0];

      // 2. Semesters
      const semRows = await db
        .insert(semesters)
        .values([
          { academicYearId: activeAy.id, number: 1, name: 'Semester 1 (Odd)', startDate: '2026-07-15', endDate: '2026-12-10', isCurrent: true },
          { academicYearId: activeAy.id, number: 3, name: 'Semester 3 (Odd)', startDate: '2026-07-15', endDate: '2026-12-10', isCurrent: true },
          { academicYearId: activeAy.id, number: 5, name: 'Semester 5 (Odd)', startDate: '2026-07-15', endDate: '2026-12-10', isCurrent: true },
          { academicYearId: activeAy.id, number: 2, name: 'Semester 2 (Even)', startDate: '2027-01-05', endDate: '2027-05-20', isCurrent: false },
        ])
        .onConflictDoNothing()
        .returning();

      const allSems = semRows.length > 0 ? semRows : await db.select().from(semesters);
      const sem1 = allSems.find((s) => s.number === 1)!;
      const sem3 = allSems.find((s) => s.number === 3)!;
      const sem5 = allSems.find((s) => s.number === 5)!;

      // 3. Departments
      const deptRows = await db
        .insert(departments)
        .values([
          { code: 'CS', name: 'Computer Applications & CS', headName: 'Dr. Meera Nair', building: 'Turing Block' },
          { code: 'IT', name: 'Information Technology', headName: 'Prof. Arvind Kulkarni', building: 'Ada Block' },
          { code: 'MGMT', name: 'Management Studies', headName: 'Dr. Sunita Deshmukh', building: 'Vanguard Hall' },
          { code: 'MATH', name: 'Applied Mathematics', headName: 'Dr. Rajeshwar Rao', building: 'Euler Wing' },
        ])
        .onConflictDoNothing()
        .returning();

      const allDepts = deptRows.length > 0 ? deptRows : await db.select().from(departments);
      const csDept = allDepts.find((d) => d.code === 'CS')!;
      const itDept = allDepts.find((d) => d.code === 'IT')!;
      const mgmtDept = allDepts.find((d) => d.code === 'MGMT')!;
      const mathDept = allDepts.find((d) => d.code === 'MATH')!;

      // 4. Courses
      const courseRows = await db
        .insert(courses)
        .values([
          { departmentId: csDept.id, code: 'BCA', name: 'Bachelor of Computer Applications', durationSemesters: 6 },
          { departmentId: csDept.id, code: 'MCA', name: 'Master of Computer Applications', durationSemesters: 4 },
          { departmentId: itDept.id, code: 'BSCIT', name: 'B.Sc Information Technology', durationSemesters: 6 },
          { departmentId: mgmtDept.id, code: 'BBA', name: 'Bachelor of Business Administration', durationSemesters: 6 },
        ])
        .onConflictDoNothing()
        .returning();

      const allCourses = courseRows.length > 0 ? courseRows : await db.select().from(courses);
      const bca = allCourses.find((c) => c.code === 'BCA')!;
      const bscit = allCourses.find((c) => c.code === 'BSCIT')!;
      const bba = allCourses.find((c) => c.code === 'BBA')!;

      // 5. Classrooms
      const roomRows = await db
        .insert(classrooms)
        .values([
          { roomNumber: '101', buildingName: 'Turing Block', floor: '1st Floor', capacity: 60, roomType: 'Regular Classroom', equipment: 'Smart Board, Projector, AC, Audio', status: 'Available' },
          { roomNumber: '102', buildingName: 'Turing Block', floor: '1st Floor', capacity: 55, roomType: 'Regular Classroom', equipment: 'Projector, Whiteboard, AC', status: 'Available' },
          { roomNumber: '201', buildingName: 'Turing Block', floor: '2nd Floor', capacity: 70, roomType: 'Regular Classroom', equipment: 'Dual Projector, AC, Mic System', status: 'Available' },
          { roomNumber: 'Lab 1', buildingName: 'Turing Block', floor: '2nd Floor', capacity: 55, roomType: 'Computer Laboratory', equipment: '55 Workstations, Fiber LAN, Smart Board, AC', status: 'Available' },
          { roomNumber: 'Lab 2', buildingName: 'Turing Block', floor: '3rd Floor', capacity: 50, roomType: 'Computer Laboratory', equipment: '50 Workstations, Linux Dual-Boot, AC', status: 'Available' },
          { roomNumber: '104', buildingName: 'Ada Block', floor: '1st Floor', capacity: 65, roomType: 'Regular Classroom', equipment: 'Projector, AC, Whiteboard', status: 'Available' },
          { roomNumber: 'Lab 3', buildingName: 'Ada Block', floor: '2nd Floor', capacity: 45, roomType: 'Science Laboratory', equipment: 'Networking Rack, Electronics Benches, Sensors', status: 'Available' },
          { roomNumber: 'Seminar Hall', buildingName: 'Vanguard Hall', floor: '3rd Floor', capacity: 120, roomType: 'Seminar Hall', equipment: 'Conference Stage, 4K Projector, Surround Sound', status: 'Available' },
          { roomNumber: 'Auditorium', buildingName: 'Central Campus', floor: 'Ground Floor', capacity: 320, roomType: 'Auditorium', equipment: 'Full AV Booth, Lighting Rig, Stage', status: 'Available' },
          { roomNumber: '205', buildingName: 'Euler Wing', floor: '2nd Floor', capacity: 40, roomType: 'Regular Classroom', equipment: 'Whiteboard, Projector', status: 'Maintenance' },
        ])
        .onConflictDoNothing()
        .returning();

      const allRooms = roomRows.length > 0 ? roomRows : await db.select().from(classrooms);

      // 6. Faculty
      const facRows = await db
        .insert(faculty)
        .values([
          { employeeId: 'FAC-101', fullName: 'Dr. Meera Nair', email: 'meera.nair@unischedule.edu', departmentId: csDept.id, designation: 'Professor & HOD', specialization: 'Database Systems & AI', maxHoursPerWeek: 18, phone: '98200-11001' },
          { employeeId: 'FAC-102', fullName: 'Prof. Vikram Sharma', email: 'vikram.sharma@unischedule.edu', departmentId: csDept.id, designation: 'Associate Professor', specialization: 'Web Technologies & Python', maxHoursPerWeek: 20, phone: '98200-11002' },
          { employeeId: 'FAC-103', fullName: 'Dr. Ananya Bose', email: 'ananya.bose@unischedule.edu', departmentId: csDept.id, designation: 'Assistant Professor', specialization: 'Data Structures & Algorithms', maxHoursPerWeek: 20, phone: '98200-11003' },
          { employeeId: 'FAC-104', fullName: 'Prof. Rohan Mehta', email: 'rohan.mehta@unischedule.edu', departmentId: csDept.id, designation: 'Assistant Professor', specialization: 'Operating Systems & Linux', maxHoursPerWeek: 20, phone: '98200-11004' },
          { employeeId: 'FAC-105', fullName: 'Prof. Arvind Kulkarni', email: 'arvind.k@unischedule.edu', departmentId: itDept.id, designation: 'Associate Professor', specialization: 'Computer Networks & Security', maxHoursPerWeek: 18, phone: '98200-11005' },
          { employeeId: 'FAC-106', fullName: 'Dr. Priya Menon', email: 'priya.menon@unischedule.edu', departmentId: itDept.id, designation: 'Assistant Professor', specialization: 'Cloud & Distributed Systems', maxHoursPerWeek: 20, phone: '98200-11006' },
          { employeeId: 'FAC-107', fullName: 'Dr. Sunita Deshmukh', email: 'sunita.d@unischedule.edu', departmentId: mgmtDept.id, designation: 'Professor', specialization: 'Software Project Management', maxHoursPerWeek: 16, phone: '98200-11007' },
          { employeeId: 'FAC-108', fullName: 'Dr. Rajeshwar Rao', email: 'rajeshwar.r@unischedule.edu', departmentId: mathDept.id, designation: 'Professor', specialization: 'Discrete Math & Statistics', maxHoursPerWeek: 18, phone: '98200-11008' },
        ])
        .onConflictDoNothing()
        .returning();

      const allFac = facRows.length > 0 ? facRows : await db.select().from(faculty);
      const f = (empId: string) => allFac.find((x) => x.employeeId === empId)!;

      // 7. Student Batches
      const batchRows = await db
        .insert(studentBatches)
        .values([
          { courseId: bca.id, semesterId: sem5.id, name: 'BCA Sem 5 - Section A', studentCount: 48, advisorFacultyId: f('FAC-102').id },
          { courseId: bca.id, semesterId: sem3.id, name: 'BCA Sem 3 - Section A', studentCount: 52, advisorFacultyId: f('FAC-103').id },
          { courseId: bscit.id, semesterId: sem5.id, name: 'BSc IT Sem 5 - Section A', studentCount: 42, advisorFacultyId: f('FAC-105').id },
          { courseId: bba.id, semesterId: sem1.id, name: 'BBA Sem 1 - Section A', studentCount: 58, advisorFacultyId: f('FAC-107').id },
        ])
        .onConflictDoNothing()
        .returning();

      const allBatches = batchRows.length > 0 ? batchRows : await db.select().from(studentBatches);
      const bca5 = allBatches.find((b) => b.name.includes('BCA Sem 5'))!;
      const bca3 = allBatches.find((b) => b.name.includes('BCA Sem 3'))!;
      const it5 = allBatches.find((b) => b.name.includes('BSc IT'))!;
      const bba1 = allBatches.find((b) => b.name.includes('BBA Sem 1'))!;

      // 8. Sample Students
      await db
        .insert(students)
        .values([
          { rollNumber: 'BCA24-001', fullName: 'Aarav Patel', email: 'aarav.patel@student.unischedule.edu', departmentId: csDept.id, courseId: bca.id, semesterId: sem5.id, batchId: bca5.id, phone: '98711-00101' },
          { rollNumber: 'BCA24-002', fullName: 'Diya Krishnan', email: 'diya.k@student.unischedule.edu', departmentId: csDept.id, courseId: bca.id, semesterId: sem5.id, batchId: bca5.id, phone: '98711-00102' },
          { rollNumber: 'BCA24-003', fullName: 'Kabir Verma', email: 'kabir.v@student.unischedule.edu', departmentId: csDept.id, courseId: bca.id, semesterId: sem5.id, batchId: bca5.id, phone: '98711-00103' },
          { rollNumber: 'BCA24-004', fullName: 'Ishita Sen', email: 'ishita.s@student.unischedule.edu', departmentId: csDept.id, courseId: bca.id, semesterId: sem5.id, batchId: bca5.id, phone: '98711-00104' },
          { rollNumber: 'BCA25-011', fullName: 'Vivaan Joshi', email: 'vivaan.j@student.unischedule.edu', departmentId: csDept.id, courseId: bca.id, semesterId: sem3.id, batchId: bca3.id, phone: '98711-00201' },
          { rollNumber: 'BCA25-012', fullName: 'Anvi Chatterjee', email: 'anvi.c@student.unischedule.edu', departmentId: csDept.id, courseId: bca.id, semesterId: sem3.id, batchId: bca3.id, phone: '98711-00202' },
          { rollNumber: 'IT24-005', fullName: 'Siddharth Rao', email: 'siddharth.r@student.unischedule.edu', departmentId: itDept.id, courseId: bscit.id, semesterId: sem5.id, batchId: it5.id, phone: '98711-00301' },
          { rollNumber: 'IT24-006', fullName: 'Neha Agarwal', email: 'neha.a@student.unischedule.edu', departmentId: itDept.id, courseId: bscit.id, semesterId: sem5.id, batchId: it5.id, phone: '98711-00302' },
          { rollNumber: 'BBA26-021', fullName: 'Karan Malhotra', email: 'karan.m@student.unischedule.edu', departmentId: mgmtDept.id, courseId: bba.id, semesterId: sem1.id, batchId: bba1.id, phone: '98711-00401' },
          { rollNumber: 'BBA26-022', fullName: 'Sneha Iyer', email: 'sneha.i@student.unischedule.edu', departmentId: mgmtDept.id, courseId: bba.id, semesterId: sem1.id, batchId: bba1.id, phone: '98711-00402' },
        ])
        .onConflictDoNothing();

      // 9. Subjects
      const subjRows = await db
        .insert(subjects)
        .values([
          // BCA Sem 5
          { departmentId: csDept.id, courseId: bca.id, semesterId: sem5.id, code: 'BCA501', name: 'Web Development & Frameworks', subjectType: 'Lecture', credits: 4, hoursPerWeek: 4, sessionDurationSlots: 1, assignedFacultyId: f('FAC-102').id, requiresLabType: '' },
          { departmentId: csDept.id, courseId: bca.id, semesterId: sem5.id, code: 'BCA502', name: 'Database Management Systems', subjectType: 'Lecture', credits: 4, hoursPerWeek: 4, sessionDurationSlots: 1, assignedFacultyId: f('FAC-101').id, requiresLabType: '' },
          { departmentId: csDept.id, courseId: bca.id, semesterId: sem5.id, code: 'BCA503', name: 'Operating Systems', subjectType: 'Lecture', credits: 4, hoursPerWeek: 3, sessionDurationSlots: 1, assignedFacultyId: f('FAC-104').id, requiresLabType: '' },
          { departmentId: csDept.id, courseId: bca.id, semesterId: sem5.id, code: 'BCA504', name: 'Software Project Management', subjectType: 'Seminar', credits: 3, hoursPerWeek: 2, sessionDurationSlots: 1, assignedFacultyId: f('FAC-107').id, requiresLabType: 'Seminar Hall' },
          { departmentId: csDept.id, courseId: bca.id, semesterId: sem5.id, code: 'BCA505L', name: 'Web Technologies Lab', subjectType: 'Lab', credits: 2, hoursPerWeek: 2, sessionDurationSlots: 2, assignedFacultyId: f('FAC-102').id, requiresLabType: 'Computer Laboratory' },
          { departmentId: csDept.id, courseId: bca.id, semesterId: sem5.id, code: 'BCA506L', name: 'SQL & DBMS Practical Lab', subjectType: 'Lab', credits: 2, hoursPerWeek: 2, sessionDurationSlots: 2, assignedFacultyId: f('FAC-101').id, requiresLabType: 'Computer Laboratory' },
          // BCA Sem 3
          { departmentId: csDept.id, courseId: bca.id, semesterId: sem3.id, code: 'BCA301', name: 'Data Structures & Algorithms', subjectType: 'Lecture', credits: 4, hoursPerWeek: 4, sessionDurationSlots: 1, assignedFacultyId: f('FAC-103').id, requiresLabType: '' },
          { departmentId: csDept.id, courseId: bca.id, semesterId: sem3.id, code: 'BCA302', name: 'Discrete Mathematics', subjectType: 'Lecture', credits: 4, hoursPerWeek: 4, sessionDurationSlots: 1, assignedFacultyId: f('FAC-108').id, requiresLabType: '' },
          { departmentId: csDept.id, courseId: bca.id, semesterId: sem3.id, code: 'BCA303', name: 'Computer Networks', subjectType: 'Lecture', credits: 3, hoursPerWeek: 3, sessionDurationSlots: 1, assignedFacultyId: f('FAC-105').id, requiresLabType: '' },
          { departmentId: csDept.id, courseId: bca.id, semesterId: sem3.id, code: 'BCA304L', name: 'DSA Programming Lab', subjectType: 'Lab', credits: 2, hoursPerWeek: 2, sessionDurationSlots: 2, assignedFacultyId: f('FAC-103').id, requiresLabType: 'Computer Laboratory' },
          // BSc IT Sem 5
          { departmentId: itDept.id, courseId: bscit.id, semesterId: sem5.id, code: 'IT501', name: 'Cloud Computing Architecture', subjectType: 'Lecture', credits: 4, hoursPerWeek: 4, sessionDurationSlots: 1, assignedFacultyId: f('FAC-106').id, requiresLabType: '' },
          { departmentId: itDept.id, courseId: bscit.id, semesterId: sem5.id, code: 'IT502', name: 'Information Security', subjectType: 'Lecture', credits: 4, hoursPerWeek: 3, sessionDurationSlots: 1, assignedFacultyId: f('FAC-105').id, requiresLabType: '' },
          { departmentId: itDept.id, courseId: bscit.id, semesterId: sem5.id, code: 'IT503L', name: 'Networking & Security Lab', subjectType: 'Lab', credits: 2, hoursPerWeek: 2, sessionDurationSlots: 2, assignedFacultyId: f('FAC-105').id, requiresLabType: 'Science Laboratory' },
        ])
        .onConflictDoNothing()
        .returning();

      const allSubjs = subjRows.length > 0 ? subjRows : await db.select().from(subjects);

      // 10. Availability constraints (sample blocks)
      await db
        .insert(facultyAvailability)
        .values([
          { facultyId: f('FAC-101').id, dayOfWeek: 'Saturday', timeSlot: '14:00-15:00', isAvailable: false, reason: 'Department research committee' },
          { facultyId: f('FAC-107').id, dayOfWeek: 'Monday', timeSlot: '09:00-10:00', isAvailable: false, reason: 'Dean briefing' },
        ])
        .onConflictDoNothing();

      const aud = allRooms.find((r) => r.roomNumber === 'Auditorium');
      if (aud) {
        await db
          .insert(classroomAvailability)
          .values([
            { classroomId: aud.id, dayOfWeek: 'Friday', timeSlot: '14:00-15:00', isAvailable: false, reason: 'University guest lecture' },
          ])
          .onConflictDoNothing();
      }

      // 11. Generate 2 real conflict-free timetables using the actual scheduling engine
      const bca5Subjects = allSubjs.filter((s) => s.courseId === bca.id && s.semesterId === sem5.id);
      const bca3Subjects = allSubjs.filter((s) => s.courseId === bca.id && s.semesterId === sem3.id);
      const activeRoomIds = allRooms.filter((r) => r.status !== 'Maintenance').map((r) => r.id);

      const gen1 = await generateAutomaticTimetable({
        title: 'BCA Sem 5 — Section A (Odd 2026-27)',
        departmentId: csDept.id,
        courseId: bca.id,
        semesterId: sem5.id,
        academicYearId: activeAy.id,
        batchId: bca5.id,
        subjectIds: bca5Subjects.map((s) => s.id),
        classroomIds: activeRoomIds,
        workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
        startHour: '09:00',
        endHour: '16:00',
        slotDurationMinutes: 60,
        lunchBreakSlot: 3, // 12:00-13:00
        shortBreakSlot: -1,
      });

      await db
        .update(timetable)
        .set({ status: 'Published', publishedAt: new Date() })
        .where(eq(timetable.id, gen1.timetable.id));

      const gen2 = await generateAutomaticTimetable({
        title: 'BCA Sem 3 — Section A (Odd 2026-27)',
        departmentId: csDept.id,
        courseId: bca.id,
        semesterId: sem3.id,
        academicYearId: activeAy.id,
        batchId: bca3.id,
        subjectIds: bca3Subjects.map((s) => s.id),
        classroomIds: activeRoomIds,
        workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
        startHour: '09:00',
        endHour: '16:00',
        slotDurationMinutes: 60,
        lunchBreakSlot: 3,
        shortBreakSlot: -1,
      });

      await db
        .update(timetable)
        .set({ status: 'Published', publishedAt: new Date() })
        .where(eq(timetable.id, gen2.timetable.id));

      // 12. Seed helpful notifications
      await db.insert(notifications).values([
        {
          targetRole: 'all',
          title: 'Odd Semester Timetables Published',
          message: 'BCA Sem 5 and BCA Sem 3 schedules for 2026-2027 are now live with verified classroom allocations.',
          category: 'published',
        },
        {
          targetRole: 'admin',
          title: 'Room 205 Marked for Maintenance',
          message: 'Euler Wing 205 is excluded from automatic allocation until projector servicing finishes.',
          category: 'classroom',
        },
        {
          targetRole: 'faculty',
          title: 'Faculty Availability Window Reminder',
          message: 'Review your weekly teaching slots and submit any timing change requests before Friday.',
          category: 'faculty',
        },
      ]);

      return true;
    } catch (err) {
      console.error('Seed failed:', err);
      return false;
    } finally {
      seedInFlight = null;
    }
  })();

  return seedInFlight;
}
