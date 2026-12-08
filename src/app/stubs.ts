import anonymizedReport from '../../fixtures/report-sample.json';
import namedSectionsReport from '../../fixtures/report-sample-named-sections.json';
import notMetReport from '../../fixtures/report-sample-not-met.json';
import type {
  Assignment,
  FileSummary,
  MergeChoices,
  MergedClass,
  ParsedGradebook,
  Report,
  Score,
  Student,
} from '../shared/types';
import type { Session } from '../shared/modules';
import { createReportController, type ControllerServices, type ReportController } from './controller';

export type StubFixture = 'anonymized' | 'named-sections' | 'not-met';

const reports: Record<StubFixture, Report> = {
  anonymized: anonymizedReport,
  'named-sections': namedSectionsReport,
  'not-met': notMetReport,
};

function createAssignment(report: Report, fileName: string, key: string): Assignment {
  return {
    key,
    canvasId: `fixture-${key}`,
    name: report.title,
    pointsPossible: report.pointsPossible,
    sourceColumns: [{ file: fileName, header: `${report.title} (1)` }],
  };
}

function createParsedGradebook(report: Report, fileName: string, assignmentKey: string): ParsedGradebook {
  const students: Student[] = report.rows.map((row, index) => ({
    canvasId: `fixture-student-${index + 1}`,
    displayName: `Sample Student ${index + 1}`,
    sortName: `Sample Student ${index + 1}`,
    section: row.section ?? null,
    sourceFile: fileName,
  }));
  const scores: Score[] = report.rows.map((row, index) => ({
    canvasId: students[index].canvasId,
    assignmentKey,
    rawText: row.score,
    status: 'scored',
    value: row.score,
  }));
  const assignment = createAssignment(report, fileName, assignmentKey);

  return {
    fileName,
    sections: [...new Set(students.map((student) => student.section).filter((section): section is string => section !== null))],
    students,
    assignments: [assignment],
    scores,
    warnings: [],
  };
}

function createMergedClass(parsed: ParsedGradebook[]): MergedClass {
  const first = parsed[0];
  if (!first) {
    return {
      files: [],
      students: [],
      assignments: [],
      scores: [],
      warnings: [],
      proposals: [],
      conflicts: [],
    };
  }

  const files: FileSummary[] = parsed.map((gradebook) => ({
    fileName: gradebook.fileName,
    sections: gradebook.sections,
    studentCount: gradebook.students.length,
    excludedTestStudent: false,
  }));
  const students = parsed.flatMap((gradebook, fileIndex) =>
    gradebook.students.map((student, studentIndex) => ({
      ...student,
      canvasId: `fixture-${fileIndex + 1}-${studentIndex + 1}`,
      section: student.section ?? (parsed.length > 1 ? `Section ${fileIndex + 1}` : null),
    })),
  );
  const idBySource = new Map<string, string>();
  parsed.forEach((gradebook, fileIndex) => {
    gradebook.students.forEach((student, studentIndex) => {
      idBySource.set(`${fileIndex}:${student.canvasId}`, `fixture-${fileIndex + 1}-${studentIndex + 1}`);
    });
  });
  const scores = parsed.flatMap((gradebook, fileIndex) =>
    gradebook.scores.map((score) => ({
      ...score,
      canvasId: idBySource.get(`${fileIndex}:${score.canvasId}`) ?? score.canvasId,
    })),
  );

  return {
    files,
    students,
    assignments: first.assignments,
    scores,
    warnings: [],
    proposals: [],
    conflicts: [],
  };
}

function createStubSession(): Session {
  let value: { parsed: ParsedGradebook[]; choices: MergeChoices } | null = null;
  return {
    get: () => value,
    set: (session) => {
      value = session;
    },
    clear: () => {
      value = null;
    },
    onExpire: () => undefined,
  };
}

export function createStubController(fixture: StubFixture = 'anonymized'): ReportController {
  const report = reports[fixture];
  const assignmentKey = `fixture-${fixture}`;
  const services: ControllerServices = {
    parseGradebook: async (fileName) => createParsedGradebook(report, fileName, assignmentKey),
    mergeGradebooks: (parsed) => createMergedClass(parsed),
    calculateReport: () => report,
    renderPdf: async () => new Blob(['PDF generation is stubbed for UI development.'], { type: 'application/pdf' }),
    session: createStubSession(),
  };
  return createReportController(services);
}
