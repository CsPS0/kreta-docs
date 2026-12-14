import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DataError, DaySchema } from "@kreta-docs/schema";
import { parse } from "yaml";
import { z } from "zod";
import { weekdayOf } from "./clock.ts";

const obj = z.strictObject;

export const AccountSchema = obj({
  user: z.string().min(1),
  password: z.string().min(1),
  role: z.enum(["Tanulo", "Gondviselo"]),
  person: z.string().min(1),
  note: z.string().min(1),
});

export const CalendarSchema = obj({
  school: obj({
    code: z.string().min(1),
    name: z.string().min(1),
    city: z.string().min(1),
    omId: z.string().min(1),
    schoolYearId: z.number().int().positive(),
  }),
  schoolYear: obj({
    start: DaySchema,
    end: DaySchema,
    firstDay: DaySchema,
    lastDay: DaySchema,
    firstSemesterEnd: DaySchema,
  }),
  breaks: z.array(
    obj({
      name: z.string().min(1),
      from: DaySchema,
      to: DaySchema,
    }),
  ),
  holidays: z.array(
    obj({
      date: DaySchema,
      name: z.string().min(1),
    }),
  ),
  bellTimes: z.array(
    obj({
      number: z.number().int().positive(),
      start: z.string().regex(/^\d{2}:\d{2}$/),
      end: z.string().regex(/^\d{2}:\d{2}$/),
    }),
  ),
  subjects: z.array(
    obj({
      id: z.string().min(1),
      name: z.string().min(1),
      category: z.string().min(1),
      categoryName: z.string().min(1),
      sortIndex: z.number().int().nonnegative(),
    }),
  ),
  teachers: z.array(
    obj({
      id: z.number().int().positive(),
      name: z.string().min(1),
      title: z.string().optional(),
      isClassTeacher: z.boolean().optional(),
    }),
  ),
});

const GuardianSchema = obj({
  name: z.string().min(1),
  email: z.string().optional(),
  phone: z.string().optional(),
  isLegalRepresentative: z.boolean(),
});

const TimetableLessonSchema = obj({
  weekday: z.number().int().min(1).max(5),
  period: z.number().int().positive(),
  subject: z.string().min(1),
  teacher: z.string().min(1),
  room: z.string().min(1),
  cancelled: z.boolean().optional(),
  substituteTeacher: z.string().optional(),
});

const TopicGroupSchema = obj({
  subject: z.string().min(1),
  items: z.array(z.string().min(1)),
});

const GradeSchema = obj({
  date: DaySchema,
  subject: z.string().min(1),
  teacher: z.string().min(1),
  theme: z.string().optional(),
  mode: z.string().optional(),
  kind: z.enum(["Osztalyzat", "Szazalekos", "Szoveges"]),
  value: z.number().int().optional(),
  text: z.string().min(1),
  weight: z.number().int().positive().optional(),
  type: z.enum(["evkozi", "felevi", "evvegi"]).optional(),
});

const ClassAverageSchema = obj({
  subject: z.string().min(1),
  classAverage: z.number(),
});

const AbsenceSchema = obj({
  date: DaySchema,
  period: z.number().int().positive(),
  subject: z.string().min(1),
  teacher: z.string().min(1),
  state: z.enum(["Igazolt", "Igazolando", "Igazolatlan"]),
  justification: z.string().optional(),
  delayMinutes: z.number().int().positive().optional(),
});

const HomeworkSchema = obj({
  id: z.string().min(1),
  subject: z.string().min(1),
  teacher: z.string().min(1),
  assignedDate: DaySchema,
  dueDate: DaySchema,
  text: z.string().min(1),
  solved: z.boolean().optional(),
  attachmentName: z.string().optional(),
});

const TestItemSchema = obj({
  id: z.string().min(1),
  date: DaySchema,
  announcedDate: DaySchema,
  period: z.number().int().positive(),
  subject: z.string().min(1),
  teacher: z.string().min(1),
  theme: z.string().min(1),
  mode: z.string().min(1),
});

const NoteSchema = obj({
  id: z.string().min(1),
  date: DaySchema,
  teacher: z.string().min(1),
  title: z.string().min(1),
  text: z.string().min(1),
  type: z.string().min(1),
});

const NoticeSchema = obj({
  id: z.string().min(1),
  validFrom: DaySchema,
  validTo: DaySchema,
  title: z.string().min(1),
  text: z.string().min(1),
  author: z.string().min(1),
});

const ReceptionSchema = obj({
  id: z.string().min(1),
  date: DaySchema,
  start: z.string().regex(/^\d{2}:\d{2}$/),
  end: z.string().regex(/^\d{2}:\d{2}$/),
  teacher: z.string().min(1),
  room: z.string().min(1),
  note: z.string().optional(),
  booked: z.boolean().optional(),
});

const MessageSchema = obj({
  id: z.number().int().positive(),
  folder: z.enum(["inbox", "sent", "deleted"]),
  date: DaySchema,
  time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  sender: z.string().min(1),
  senderTitle: z.string().min(1),
  recipients: z.array(z.string().min(1)).optional(),
  subject: z.string().min(1),
  body: z.string().min(1),
  read: z.boolean(),
  attachmentName: z.string().optional(),
});

export const PersonSchema = obj({
  id: z.string().min(1),
  name: z.string().min(1),
  birthDate: DaySchema,
  motherName: z.string().min(1),
  birthPlace: z.string().min(1),
  educationId: z.string(),
  className: z.string().min(1),
  email: z.string().optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
  bankAccount: z.string().optional(),
  guardians: z.array(GuardianSchema).optional(),
  classTeacher: z.string().optional(),
  timetable: z.array(TimetableLessonSchema),
  topics: z.array(TopicGroupSchema),
  grades: z.array(GradeSchema),
  classAverages: z.array(ClassAverageSchema),
  absences: z.array(AbsenceSchema),
  homework: z.array(HomeworkSchema),
  tests: z.array(TestItemSchema),
  notes: z.array(NoteSchema),
  notices: z.array(NoticeSchema),
  receptions: z.array(ReceptionSchema),
  messages: z.array(MessageSchema),
});

export type Account = z.infer<typeof AccountSchema>;
export type Calendar = z.infer<typeof CalendarSchema>;
export type Person = z.infer<typeof PersonSchema>;
export type Practice = {
  accounts: Account[];
  calendar: Calendar;
  people: Person[];
};

const ARROWS_AND_MARKS = /[\u00A9\u00AE\u2122\u2190-\u21FF]/u;
const PICTOGRAPH = /\p{Extended_Pictographic}|\p{Emoji_Presentation}|[\uFE0F\u20E3]/gu;

function hasEmoji(text: string): boolean {
  return (text.match(PICTOGRAPH) ?? []).some((m) => !ARROWS_AND_MARKS.test(m));
}

function scanEmoji(value: unknown, where: string, problems: string[]): void {
  if (typeof value === "string") {
    if (hasEmoji(value)) problems.push(`${where}: contains an emoji`);
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => scanEmoji(v, `${where}[${i}]`, problems));
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      scanEmoji(v, `${where}.${k}`, problems);
    }
  }
}

function readYaml<T>(file: string, rel: string, schema: z.ZodType<T>, problems: string[]): T | undefined {
  if (!existsSync(file)) {
    problems.push(`${rel}: missing file`);
    return undefined;
  }
  let raw: unknown;
  try {
    raw = parse(readFileSync(file, "utf8"));
  } catch (e) {
    problems.push(`${rel}: ${(e as Error).message.split("\n")[0]}`);
    return undefined;
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    for (const issue of result.error.issues) {
      problems.push(`${rel}: ${issue.path.join(".") || "(file)"}: ${issue.message}`);
    }
    return undefined;
  }
  return result.data;
}

/** Loads accounts, calendar, and fictional people from data/practice. */
export function loadPractice(dir: string): Practice {
  const problems: string[] = [];
  const accounts = readYaml(join(dir, "accounts.yaml"), "practice/accounts.yaml", z.array(AccountSchema), problems);
  const calendar = readYaml(join(dir, "calendar.yaml"), "practice/calendar.yaml", CalendarSchema, problems);

  const peopleDir = join(dir, "people");
  const people: Person[] = [];
  if (!existsSync(peopleDir)) {
    problems.push("practice/people: missing folder");
  } else {
    const entries = readdirSync(peopleDir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(".yaml")) {
        problems.push(`practice/people/${entry.name}: expected a .yaml file`);
        continue;
      }
      const person = readYaml(join(peopleDir, entry.name), `practice/people/${entry.name}`, PersonSchema, problems);
      if (!person) continue;
      const expectedId = entry.name.slice(0, -".yaml".length);
      if (person.id !== expectedId) {
        problems.push(`practice/people/${entry.name}: id "${person.id}" does not match filename "${expectedId}"`);
        continue;
      }
      people.push(person);
    }
  }

  if (problems.length > 0 || !accounts || !calendar) {
    throw new DataError(problems);
  }
  return { accounts, calendar, people };
}

/** Returns true if the YYYY-MM-DD day is a teaching day in the practice calendar. */
export function isSchoolDay(day: string, calendar: Calendar): boolean {
  if (day < calendar.schoolYear.firstDay || day > calendar.schoolYear.lastDay) return false;
  const dow = weekdayOf(day);
  if (dow > 5) return false;
  if (calendar.breaks.some((b) => day >= b.from && day <= b.to)) return false;
  if (calendar.holidays.some((h) => h.date === day)) return false;
  return true;
}

/** Validates consistency of fictional accounts, calendar, and people. */
export function checkPractice(p: Practice): string[] {
  const problems: string[] = [];
  scanEmoji(p, "practice", problems);

  const peopleById = new Map(p.people.map((person) => [person.id, person]));
  const seenUsers = new Set<string>();
  for (const acc of p.accounts) {
    if (seenUsers.has(acc.user)) problems.push(`accounts: duplicate user "${acc.user}"`);
    seenUsers.add(acc.user);
    if (!peopleById.has(acc.person)) problems.push(`accounts (${acc.user}): unknown person "${acc.person}"`);
  }

  const subjects = new Set(p.calendar.subjects.map((s) => s.name));
  const periods = new Set(p.calendar.bellTimes.map((b) => b.number));

  for (const person of p.people) {
    const at = `people/${person.id}.yaml`;

    if (!/^0000000\d{4}$/.test(person.educationId)) {
      problems.push(`${at}: educationId "${person.educationId}" must be 11 digits starting with 0000000`);
    }

    const lessonSlots = new Map<string, { subject: string; teacher: string }>();
    person.timetable.forEach((lesson, i) => {
      if (!subjects.has(lesson.subject)) {
        problems.push(`${at}: timetable[${i}]: unknown subject "${lesson.subject}"`);
      }
      if (!periods.has(lesson.period)) {
        problems.push(`${at}: timetable[${i}]: period ${lesson.period} is outside bellTimes`);
      }
      lessonSlots.set(`${lesson.weekday}:${lesson.period}`, {
        subject: lesson.subject,
        teacher: lesson.teacher,
      });
    });

    person.topics.forEach((group, i) => {
      if (!subjects.has(group.subject)) {
        problems.push(`${at}: topics[${i}]: unknown subject "${group.subject}"`);
      }
    });

    person.grades.forEach((grade, i) => {
      if (!subjects.has(grade.subject)) {
        problems.push(`${at}: grades[${i}]: unknown subject "${grade.subject}"`);
      }
      if (!isSchoolDay(grade.date, p.calendar)) {
        problems.push(`${at}: grades[${i}]: date ${grade.date} is not a school day`);
      }
    });

    person.classAverages.forEach((avg, i) => {
      if (!subjects.has(avg.subject)) {
        problems.push(`${at}: classAverages[${i}]: unknown subject "${avg.subject}"`);
      }
    });

    person.absences.forEach((absence, i) => {
      if (!subjects.has(absence.subject)) {
        problems.push(`${at}: absences[${i}]: unknown subject "${absence.subject}"`);
      }
      if (!periods.has(absence.period)) {
        problems.push(`${at}: absences[${i}]: period ${absence.period} is outside bellTimes`);
      }
      if (!isSchoolDay(absence.date, p.calendar)) {
        problems.push(`${at}: absences[${i}]: date ${absence.date} is not a school day`);
      }
      const dow = weekdayOf(absence.date);
      const slot = lessonSlots.get(`${dow}:${absence.period}`);
      if (!slot || slot.subject !== absence.subject) {
        problems.push(
          `${at}: absences[${i}]: ${absence.date} period ${absence.period} (${absence.subject}) is not in timetable`,
        );
      }
    });

    person.homework.forEach((hw, i) => {
      if (!subjects.has(hw.subject)) {
        problems.push(`${at}: homework[${i}]: unknown subject "${hw.subject}"`);
      }
      if (!isSchoolDay(hw.assignedDate, p.calendar)) {
        problems.push(`${at}: homework[${i}]: assignedDate ${hw.assignedDate} is not a school day`);
      }
    });

    person.tests.forEach((t, i) => {
      if (!subjects.has(t.subject)) {
        problems.push(`${at}: tests[${i}]: unknown subject "${t.subject}"`);
      }
      if (!periods.has(t.period)) {
        problems.push(`${at}: tests[${i}]: period ${t.period} is outside bellTimes`);
      }
      if (!isSchoolDay(t.date, p.calendar)) {
        problems.push(`${at}: tests[${i}]: date ${t.date} is not a school day`);
      }
    });

    const msgIds = new Set<number>();
    person.messages.forEach((m, i) => {
      if (msgIds.has(m.id)) problems.push(`${at}: messages[${i}]: duplicate message id ${m.id}`);
      msgIds.add(m.id);
    });
  }

  return problems;
}
