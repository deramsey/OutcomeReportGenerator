import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReportController } from '../../app/controller';
import { message, ui } from '../../shared/messages';
import type {
  CalcError,
  MergeChoices,
  Report,
  ReportOptions,
  TargetMode,
} from '../../shared/types';
import { useControllerState } from '../hooks/useControllerState';
import { InfoIcon } from '../icons';
import { isCalcError, type StepId } from '../types';
import { isValidDecimalString } from '../utils/decimalCompare';
import { HeaderBar } from './HeaderBar';
import { Step1Upload } from './Step1Upload';
import { Step2Assignment } from './Step2Assignment';
import { Step3Options } from './Step3Options';
import { Step4Preview } from './Step4Preview';
import { StepNav } from './StepNav';

function createDefaultChoices(): MergeChoices {
  return {
    confirmedMatches: [],
    pointsPossible: {},
  };
}

function createDefaultOptions(): ReportOptions {
  return {
    assignmentKey: '',
    targetMode: 'percent',
    targetValue: '70',
    targetRate: '70',
    anonymize: true,
    blankPolicy: 'exclude',
    headerFields: {},
  };
}

export interface OutcomeReportAppProps {
  controller: ReportController;
}

export function OutcomeReportApp({ controller }: OutcomeReportAppProps) {
  const snapshot = useControllerState(controller);
  const { merged, files, parseErrors, status, sessionExpired } = snapshot;

  const [currentStep, setCurrentStep] = useState<StepId>(1);
  const [focusRequest, setFocusRequest] = useState<{ step: StepId; seq: number } | null>(null);
  const [choices, setChoices] = useState<MergeChoices>(createDefaultChoices);
  const [options, setOptions] = useState<ReportOptions>(createDefaultOptions);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const step1HeadingRef = useRef<HTMLHeadingElement | null>(null);
  const step2HeadingRef = useRef<HTMLHeadingElement | null>(null);
  const step3HeadingRef = useRef<HTMLHeadingElement | null>(null);
  const step4HeadingRef = useRef<HTMLHeadingElement | null>(null);
  const announceRafRef = useRef<number | null>(null);

  const announce = useCallback((text: string) => {
    if (announceRafRef.current !== null) {
      window.cancelAnimationFrame(announceRafRef.current);
      announceRafRef.current = null;
    }
    setAnnouncement('');
    announceRafRef.current = window.requestAnimationFrame(() => {
      announceRafRef.current = null;
      setAnnouncement(text);
    });
  }, []);

  useEffect(
    () => () => {
      if (announceRafRef.current !== null) {
        window.cancelAnimationFrame(announceRafRef.current);
      }
    },
    [],
  );

  const requestFocusStep = useCallback((step: StepId) => {
    setFocusRequest((prev) => ({ step, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  // Reset UI entries and return to Step 1 when the 30-minute idle timer expires (AC-14).
  const prevExpiredRef = useRef(false);
  useEffect(() => {
    if (sessionExpired && !prevExpiredRef.current) {
      setChoices(createDefaultChoices());
      setOptions(createDefaultOptions());
      setDownloadError(null);
      setCurrentStep(1);
      announce(message('session-expired'));
      requestFocusStep(1);
    }
    prevExpiredRef.current = sessionExpired;
  }, [sessionExpired, announce, requestFocusStep]);

  const assignments = useMemo(() => {
    if (!merged) return [];
    return controller.listAssignments();
  }, [controller, merged]);

  const hasUnresolvedConflicts = useMemo(() => {
    if (!merged) return false;
    return merged.conflicts.some((c) => !choices.pointsPossible[c.assignmentKey]);
  }, [merged, choices.pointsPossible]);

  const hasBlockingWarnings = useMemo(() => {
    if (!merged) return false;
    return merged.warnings.some((w) => w.severity === 'blocking');
  }, [merged]);

  const hasBlockingIssues = hasUnresolvedConflicts || hasBlockingWarnings;

  const step2Unlocked =
    merged !== null &&
    files.length > 0 &&
    assignments.length > 0 &&
    !hasBlockingIssues;

  const selectedAssignment = useMemo(() => {
    if (!options.assignmentKey) return null;
    return assignments.find((a) => a.key === options.assignmentKey) ?? null;
  }, [assignments, options.assignmentKey]);

  const step3Unlocked = step2Unlocked && selectedAssignment !== null;
  const maxUnlockedStep: StepId = step3Unlocked ? 4 : step2Unlocked ? 2 : 1;

  // Guard against staying on a step that became locked after file removal / conflict.
  const effectiveStep: StepId = currentStep > maxUnlockedStep ? maxUnlockedStep : currentStep;

  // Apply programmatic focus reliably after React commits the active step DOM.
  useEffect(() => {
    if (!focusRequest) return;
    const refMap: Record<StepId, RefObject<HTMLHeadingElement | null>> = {
      1: step1HeadingRef,
      2: step2HeadingRef,
      3: step3HeadingRef,
      4: step4HeadingRef,
    };
    const targetRef = refMap[focusRequest.step];
    if (targetRef.current) {
      targetRef.current.focus();
    }
  }, [focusRequest, effectiveStep]);

  const targetWarnings = useMemo(() => {
    if (!step3Unlocked || !selectedAssignment) return [];
    return controller.checkTarget(options);
  }, [controller, options, selectedAssignment, step3Unlocked]);

  const targetEquivalent = useMemo(() => {
    if (!step3Unlocked || !selectedAssignment) return null;
    return controller.targetEquivalent(
      options.assignmentKey,
      options.targetMode,
      options.targetValue,
    );
  }, [
    controller,
    options.assignmentKey,
    options.targetMode,
    options.targetValue,
    selectedAssignment,
    step3Unlocked,
  ]);

  const hasBlockingTargetError = useMemo(() => {
    const trimmed = options.targetValue.trim();
    if (trimmed.length === 0 || !isValidDecimalString(trimmed)) return true;
    return targetWarnings.some((w) => w.severity === 'blocking');
  }, [options.targetValue, targetWarnings]);

  // Live preview computed strictly by the controller (shared calculator — zero UI math).
  const preview: Report | CalcError | null = useMemo(() => {
    if (!step3Unlocked || !selectedAssignment) return null;
    return controller.preview(options);
  }, [controller, options, selectedAssignment, step3Unlocked]);

  // Announce preview recalculations politely when on Steps 3/4.
  const lastPreviewResultRef = useRef<string>('');
  useEffect(() => {
    if (effectiveStep < 3 || !preview || isCalcError(preview)) return;
    const summary = `${ui.preview.updated} ${preview.resultText}`;
    if (summary !== lastPreviewResultRef.current) {
      lastPreviewResultRef.current = summary;
      announce(summary);
    }
  }, [effectiveStep, preview, announce]);

  const handleSelectStep = useCallback(
    (step: StepId) => {
      if (step > maxUnlockedStep) return;
      setCurrentStep(step);
      requestFocusStep(step);
    },
    [maxUnlockedStep, requestFocusStep],
  );

  const handleAddFiles = useCallback(
    async (incomingFiles: File[]) => {
      setDownloadError(null);
      await controller.addFiles(incomingFiles);
      const latest = controller.getState();
      if (incomingFiles.length === 1 && latest.parseErrors.length === 0) {
        announce(ui.upload.added(incomingFiles[0].name));
      } else if (latest.files.length > 0 && latest.parseErrors.length === 0) {
        const sections = Array.from(new Set(latest.files.flatMap((f) => f.sections)));
        announce(
          ui.upload.fileSummary(
            sections.length > 0 ? sections.join(', ') : ui.aria.noSection,
            latest.merged?.students.length ?? 0,
          ),
        );
      }
    },
    [controller, announce],
  );

  const handleRemoveFile = useCallback(
    (fileName: string) => {
      setDownloadError(null);
      controller.removeFile(fileName);
      const latest = controller.getState();
      if (latest.files.length === 0) {
        setChoices(createDefaultChoices());
        setCurrentStep(1);
      }
      if (
        options.assignmentKey &&
        !controller.listAssignments().some((a) => a.key === options.assignmentKey)
      ) {
        setOptions((prev) => ({ ...prev, assignmentKey: '' }));
      }
      announce(ui.upload.removed(fileName));
    },
    [controller, options.assignmentKey, announce],
  );

  const handleToggleProposal = useCallback(
    (proposalId: string, confirm: boolean) => {
      const exists = choices.confirmedMatches.includes(proposalId);
      const nextConfirmed = confirm
        ? exists
          ? choices.confirmedMatches
          : [...choices.confirmedMatches, proposalId]
        : choices.confirmedMatches.filter((id) => id !== proposalId);

      const nextChoices: MergeChoices = {
        ...choices,
        confirmedMatches: nextConfirmed,
      };
      setChoices(nextChoices);
      controller.confirmChoices(nextChoices);

      if (
        options.assignmentKey &&
        !controller.listAssignments().some((a) => a.key === options.assignmentKey)
      ) {
        setOptions((prev) => ({ ...prev, assignmentKey: '' }));
      }
    },
    [choices, controller, options.assignmentKey],
  );

  const handleResolveConflict = useCallback(
    (assignmentKey: string, pointsPossible: string) => {
      const nextChoices: MergeChoices = {
        ...choices,
        pointsPossible: {
          ...choices.pointsPossible,
          [assignmentKey]: pointsPossible,
        },
      };
      setChoices(nextChoices);
      controller.confirmChoices(nextChoices);
    },
    [choices, controller],
  );

  const handleSelectAssignment = useCallback(
    (assignmentKey: string) => {
      setDownloadError(null);
      const nextAssignment = assignments.find((a) => a.key === assignmentKey);
      setOptions((prev) => ({
        ...prev,
        assignmentKey,
        targetMode:
          nextAssignment && nextAssignment.pointsPossible === null ? 'points' : prev.targetMode,
      }));
      setCurrentStep(3);
      if (nextAssignment) {
        announce(ui.assignment.select(nextAssignment.name));
      }
      requestFocusStep(3);
    },
    [assignments, announce, requestFocusStep],
  );

  const handleChangeTargetMode = useCallback(
    (nextMode: TargetMode) => {
      if (nextMode === options.targetMode) return;
      const converted = controller.targetEquivalent(
        options.assignmentKey,
        options.targetMode,
        options.targetValue,
        'full',
      );
      setOptions((prev) => ({
        ...prev,
        targetMode: nextMode,
        targetValue: converted ?? prev.targetValue,
      }));
    },
    [controller, options.assignmentKey, options.targetMode, options.targetValue],
  );

  const handleDownloadPdf = useCallback(async () => {
    if (!preview || isCalcError(preview) || isDownloading || hasBlockingTargetError) return;
    setIsDownloading(true);
    setDownloadError(null);
    try {
      await controller.downloadPdf(options);
      announce(ui.preview.downloaded);
    } catch {
      setDownloadError(ui.preview.downloadFailed);
    } finally {
      setIsDownloading(false);
    }
  }, [controller, options, preview, isDownloading, hasBlockingTargetError, announce]);

  const handleStartOver = useCallback(() => {
    controller.startOver();
    setChoices(createDefaultChoices());
    setOptions(createDefaultOptions());
    setDownloadError(null);
    setCurrentStep(1);
    lastPreviewResultRef.current = '';
    announce(ui.aria.startOverAnnounced);
    requestFocusStep(1);
  }, [controller, announce, requestFocusStep]);

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        {ui.aria.skipToMain}
      </a>

      <HeaderBar
        onStartOver={handleStartOver}
        startOverDisabled={status === 'reading' || isDownloading}
      />

      <main id="main-content" tabIndex={-1} className="app-main">
        {sessionExpired && (
          <div className="alert-stack">
            <div className="alert alert--info" role="status">
              <InfoIcon className="alert__icon" size={18} />
              <div className="alert__body">
                <p className="alert__title">{message('session-expired')}</p>
              </div>
            </div>
          </div>
        )}

        <StepNav
          currentStep={effectiveStep}
          maxUnlockedStep={maxUnlockedStep}
          step1NeedsAttention={hasBlockingIssues}
          onSelectStep={handleSelectStep}
        />

        {effectiveStep === 1 && (
          <Step1Upload
            merged={merged}
            files={files}
            parseErrors={parseErrors}
            choices={choices}
            isReading={status === 'reading'}
            canContinue={step2Unlocked}
            hasBlockingIssues={hasBlockingIssues}
            headingRef={step1HeadingRef}
            onAddFiles={handleAddFiles}
            onRemoveFile={handleRemoveFile}
            onToggleProposal={handleToggleProposal}
            onResolveConflict={handleResolveConflict}
            onContinue={() => handleSelectStep(2)}
          />
        )}

        {effectiveStep === 2 && (
          <Step2Assignment
            assignments={assignments}
            selectedAssignmentKey={options.assignmentKey}
            headingRef={step2HeadingRef}
            onSelectAssignment={handleSelectAssignment}
            onBack={() => handleSelectStep(1)}
            onContinue={() => handleSelectStep(3)}
          />
        )}

        {(effectiveStep === 3 || effectiveStep === 4) && selectedAssignment && (
          <div className="workspace-split">
            <Step3Options
              assignment={selectedAssignment}
              options={options}
              targetEquivalent={targetEquivalent}
              targetWarnings={targetWarnings}
              headingRef={step3HeadingRef}
              onChangeOptions={(next) => {
                setDownloadError(null);
                setOptions(next);
              }}
              onChangeTargetMode={handleChangeTargetMode}
              onBackToAssignment={() => handleSelectStep(2)}
            />

            <Step4Preview
              preview={preview}
              hasBlockingTargetError={hasBlockingTargetError}
              isDownloading={isDownloading}
              downloadError={downloadError}
              headingRef={step4HeadingRef}
              onDownloadPdf={handleDownloadPdf}
            />
          </div>
        )}
      </main>

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
    </div>
  );
}
