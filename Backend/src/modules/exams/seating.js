function shuffleInPlace(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function makeBenchLabel(seatNumber, seatsPerBench) {
  if (seatsPerBench === 2) {
    const bench = Math.ceil(seatNumber / 2);
    const side = seatNumber % 2 === 1 ? "A" : "B";
    return `B${bench}-${side}`;
  }
  return `S${String(seatNumber).padStart(2, "0")}`;
}

/**
 * Interleave students from different classes so consecutive seats/benches avoid
 * placing two students from the same class next to each other whenever possible.
 * Picks from the remaining class bucket with the most students (excluding the
 * previously placed class when another class is still available).
 */
export function interleaveByClass(students) {
  const buckets = new Map();
  for (const s of students) {
    if (!buckets.has(s.classId)) buckets.set(s.classId, []);
    buckets.get(s.classId).push(s);
  }
  // Shuffle within each class bucket so classmates are also mixed randomly
  const queues = Array.from(buckets.entries()).map(([classId, items]) => ({
    classId,
    items: shuffleInPlace(items),
  }));

  const ordered = [];
  let lastClassId = null;

  while (true) {
    const available = queues.filter((q) => q.items.length > 0);
    if (!available.length) break;

    const preferred = available.filter((q) => q.classId !== lastClassId);
    const pool = preferred.length ? preferred : available;
    pool.sort((a, b) => b.items.length - a.items.length || a.classId.localeCompare(b.classId));

    const chosen = pool[0];
    const nextStudent = chosen.items.shift();
    ordered.push(nextStudent);
    lastClassId = chosen.classId;
  }

  return ordered;
}

/**
 * Build a room-by-room exam seating plan without modifying student enrolment.
 */
export function buildSeatingPlan({
  students,
  rooms,
  mode = "interleave",
  seatsPerBench = 2,
  classIds = [],
}) {
  const validMode = ["interleave", "shuffle", "sequential", "class-alphabetical"].includes(mode) ? mode : "interleave";
  const benchSize = seatsPerBench === 1 ? 1 : 2;

  const sortedBase = [...students].sort(
    (a, b) =>
      (a.classOrder ?? 9999) - (b.classOrder ?? 9999) ||
      (a.className || "").localeCompare(b.className || "") ||
      (a.sectionName || "").localeCompare(b.sectionName || "") ||
      (Number(a.rollNumber) || 9999) - (Number(b.rollNumber) || 9999) ||
      (a.fullName || "").localeCompare(b.fullName || ""),
  );

  let ordered;
  if (validMode === "shuffle") {
    ordered = shuffleInPlace(sortedBase);
  } else if (validMode === "sequential") {
    ordered = sortedBase;
  } else if (validMode === "class-alphabetical") {
    ordered = [...students].sort(
      (a, b) =>
        (a.classOrder ?? 9999) - (b.classOrder ?? 9999) ||
        (a.className || "").localeCompare(b.className || "") ||
        (a.fullName || "").localeCompare(b.fullName || "") ||
        (a.admissionNumber || "").localeCompare(b.admissionNumber || ""),
    );
  } else {
    ordered = interleaveByClass(sortedBase);
  }

  const normalizedRooms = rooms.map((r) => ({
    roomId: r.roomId,
    roomName: r.roomName,
    roomCode: r.roomCode,
    location: r.location || null,
    capacity: Math.max(1, Math.floor(Number(r.capacity) || 1)),
  }));

  const assignments = [];
  let cursor = 0;

  for (const room of normalizedRooms) {
    for (let seat = 1; seat <= room.capacity && cursor < ordered.length; seat += 1) {
      const student = ordered[cursor];
      cursor += 1;
      assignments.push({
        roomId: room.roomId,
        roomName: room.roomName,
        roomCode: room.roomCode,
        seatNumber: seat,
        benchLabel: makeBenchLabel(seat, benchSize),
        studentId: student.studentId,
        admissionNumber: student.admissionNumber,
        fullName: student.fullName,
        classId: student.classId,
        className: student.className,
        sectionId: student.sectionId,
        sectionName: student.sectionName,
        rollNumber: student.rollNumber,
      });
    }
  }

  const unplaced = ordered.slice(cursor).map((student) => ({
    studentId: student.studentId,
    admissionNumber: student.admissionNumber,
    fullName: student.fullName,
    classId: student.classId,
    className: student.className,
    sectionId: student.sectionId,
    sectionName: student.sectionName,
    rollNumber: student.rollNumber,
  }));

  const now = new Date().toISOString();
  return {
    mode: validMode,
    seatsPerBench: benchSize,
    classIds: [...new Set(classIds)],
    rooms: normalizedRooms,
    assignments,
    unplaced,
    generatedAt: now,
    updatedAt: now,
  };
}
