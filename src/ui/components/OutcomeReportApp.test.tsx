import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createReportController,
  type ControllerServices,
  type ReportController,
} from '../../app/controller';
import { createStubController } from '../../app/stubs';
import type { Session } from '../../shared/modules';
import type { MergeChoices, MergedClass, ParsedGradebook } from '../../shared/types';
import { OutcomeReportApp } from './OutcomeReportApp';

function makeCsvFile(name: string): File {
  const file = new File(['Student,ID\n'], name, { type: 'text/csv' });
  Object.defineProperty(file, 'arrayBuffer', {
    value: vi.fn().mockResolvedValue(new ArrayBuffer(8)),
  });
  return file;
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('OutcomeReportApp', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  async function renderApp(controller: ReportController) {
    await act(async () => {
      root.render(<OutcomeReportApp controller={controller} />);
    });
  }

  it('unlocks steps in order, preserves entries when going back, and resets on Start over', async () => {
    const controller = createStubController('anonymized');
    await renderApp(controller);

    // Initially on Step 1; Steps 2-4 locked
    const stepButtons = Array.from(container.querySelectorAll<HTMLButtonElement>('.stepper__button'));
    expect(stepButtons).toHaveLength(4);
    expect(stepButtons[0].getAttribute('aria-current')).toBe('step');
    expect(stepButtons[1].disabled).toBe(true);
    expect(stepButtons[2].disabled).toBe(true);
    expect(stepButtons[3].disabled).toBe(true);

    // Upload a CSV file through the controller (as the file input handler does)
    await act(async () => {
      await controller.addFiles([makeCsvFile('section-a.csv')]);
    });

    expect(container.textContent).toContain('section-a.csv');
    expect(stepButtons[1].disabled).toBe(false);

    // Continue to Step 2
    const nextButton = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((btn) =>
      btn.textContent?.includes('Next:'),
    );
    expect(nextButton).toBeTruthy();
    await act(async () => {
      nextButton?.click();
    });

    // Select assignment -> opens Steps 3 & 4
    const assignmentButton = container.querySelector<HTMLButtonElement>('.assignment-option');
    expect(assignmentButton).toBeTruthy();
    await act(async () => {
      assignmentButton?.click();
    });

    expect(container.querySelector('#step-3-heading')).toBeTruthy();
    expect(container.querySelector('#step-4-heading')).toBeTruthy();

    // Verify anonymize is ON by default and target rate defaults to 70
    const anonymizeSwitch = container.querySelector<HTMLButtonElement>('[role="switch"]');
    expect(anonymizeSwitch?.getAttribute('aria-checked')).toBe('true');

    const rateInput = Array.from(container.querySelectorAll<HTMLInputElement>('input[inputmode="decimal"]'))[1];
    expect(rateInput?.value).toBe('70');

    // Change target rate to 80 and toggle anonymize OFF
    await act(async () => {
      setInputValue(rateInput, '80');
      anonymizeSwitch?.click();
    });

    expect(rateInput.value).toBe('80');
    expect(anonymizeSwitch?.getAttribute('aria-checked')).toBe('false');

    // Go back to Step 1 and return to Step 3 — entries must be preserved
    await act(async () => {
      stepButtons[0].click();
    });
    expect(container.querySelector('#step-1-heading')).toBeTruthy();

    await act(async () => {
      stepButtons[2].click();
    });
    const rateInputAfterReturn = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[inputmode="decimal"]'),
    )[1];
    const switchAfterReturn = container.querySelector<HTMLButtonElement>('[role="switch"]');
    expect(rateInputAfterReturn?.value).toBe('80');
    expect(switchAfterReturn?.getAttribute('aria-checked')).toBe('false');

    // Start over clears immediately, returns to Step 1, and focuses Step 1 heading
    const startOverBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (btn) => btn.textContent?.trim() === 'Start over',
    );
    await act(async () => {
      startOverBtn?.click();
    });
    expect(container.querySelector('#step-1-heading')).toBeTruthy();
    expect(document.activeElement?.id).toBe('step-1-heading');
    expect(container.textContent).not.toContain('section-a.csv');
    expect(controller.getState().files).toHaveLength(0);
  });

  it('blocks Step 2 until points-possible conflicts are resolved and supports proposal confirmation', async () => {
    let stored: { parsed: ParsedGradebook[]; choices: MergeChoices } | null = null;
    const session: Session = {
      get: () => stored,
      set: (value) => {
        stored = value;
      },
      clear: () => {
        stored = null;
      },
      onExpire: () => undefined,
    };

    const mergeGradebooks = (parsed: ParsedGradebook[], choices: MergeChoices): MergedClass => {
      const resolved = Boolean(choices.pointsPossible['essay-1']);
      return {
        files: parsed.map((p) => ({
          fileName: p.fileName,
          sections: p.sections,
          studentCount: p.students.length,
          excludedTestStudent: true,
        })),
        students: parsed.flatMap((p) => p.students),
        assignments: [
          {
            key: 'essay-1',
            canvasId: '100',
            name: 'Essay 1',
            pointsPossible: choices.pointsPossible['essay-1'] ?? '30',
            sourceColumns: [],
          },
        ],
        scores: [],
        warnings: resolved
          ? []
          : [
              {
                code: 'points-conflict',
                severity: 'blocking',
                params: { name: 'Essay 1', values: '30, 25' },
              },
            ],
        proposals: [
          {
            id: 'prop-1',
            name: 'Lab 1',
            pointsPossible: '10',
            members: [
              { file: 'shell-1.csv', header: 'Lab 1 (11)' },
              { file: 'shell-2.csv', header: 'Lab 1 (22)' },
            ],
          },
        ],
        conflicts: resolved
          ? []
          : [
              {
                assignmentKey: 'essay-1',
                name: 'Essay 1',
                options: [
                  { file: 'shell-1.csv', pointsPossible: '30' },
                  { file: 'shell-2.csv', pointsPossible: '25' },
                ],
              },
            ],
      };
    };

    const services: ControllerServices = {
      parseGradebook: async (fileName) => ({
        fileName,
        sections: ['Sec 01'],
        students: [
          {
            canvasId: 's1',
            displayName: 'Student, One',
            sortName: 'Student, One',
            section: 'Sec 01',
            sourceFile: fileName,
          },
        ],
        assignments: [],
        scores: [],
        warnings: [],
      }),
      mergeGradebooks,
      calculateReport: () => ({ code: 'no-counted-students', params: {} }),
      renderPdf: async () => new Blob(),
      session,
    };

    const controller = createReportController(services);
    await renderApp(controller);

    await act(async () => {
      await controller.addFiles([makeCsvFile('shell-1.csv')]);
    });

    // Step 2 must be locked while points conflict is unresolved
    const stepButtons = Array.from(container.querySelectorAll<HTMLButtonElement>('.stepper__button'));
    expect(stepButtons[1].disabled).toBe(true);

    // Confirm proposal
    const confirmMatchBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (btn) => btn.textContent?.trim() === 'Same assignment',
    );
    await act(async () => {
      confirmMatchBtn?.click();
    });
    expect(confirmMatchBtn?.getAttribute('aria-pressed')).toBe('true');

    // Resolve conflict by picking 30 pts
    const radio30 = container.querySelector<HTMLInputElement>('input[type="radio"][value="30"]');
    expect(radio30).toBeTruthy();
    await act(async () => {
      radio30?.click();
    });

    expect(stepButtons[1].disabled).toBe(false);
  });

  it('returns to Step 1 and shows a notice when the session expires from inactivity', async () => {
    let expireCallback: (() => void) | undefined;
    let stored: { parsed: ParsedGradebook[]; choices: MergeChoices } | null = null;
    const session: Session = {
      get: () => stored,
      set: (value) => {
        stored = value;
      },
      clear: () => {
        stored = null;
      },
      onExpire: (cb) => {
        expireCallback = cb;
      },
    };

    const services: ControllerServices = {
      parseGradebook: async (fileName) => ({
        fileName,
        sections: ['Sec A'],
        students: [
          {
            canvasId: '1',
            displayName: 'A',
            sortName: 'A',
            section: 'Sec A',
            sourceFile: fileName,
          },
        ],
        assignments: [
          {
            key: 'a1',
            canvasId: '1',
            name: 'Quiz 1',
            pointsPossible: '10',
            sourceColumns: [],
          },
        ],
        scores: [],
        warnings: [],
      }),
      mergeGradebooks: (parsed) => ({
        files: parsed.map((p) => ({
          fileName: p.fileName,
          sections: p.sections,
          studentCount: p.students.length,
          excludedTestStudent: false,
        })),
        students: parsed.flatMap((p) => p.students),
        assignments: parsed[0]?.assignments ?? [],
        scores: [],
        warnings: [],
        proposals: [],
        conflicts: [],
      }),
      calculateReport: () => ({ code: 'no-counted-students', params: {} }),
      renderPdf: async () => new Blob(),
      session,
    };

    const controller = createReportController(services);
    await renderApp(controller);
    await act(async () => {
      await controller.addFiles([makeCsvFile('sec-a.csv')]);
    });

    await act(async () => {
      expireCallback?.();
    });

    expect(container.querySelector('#step-1-heading')).toBeTruthy();
    expect(container.textContent).toContain('30 minutes');
  });
});
