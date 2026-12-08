import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReportController } from '../../app/controller';
import { message, ui } from '../../shared/messages';
import type {
  AssignmentKind,
  CalcError,
  MergeChoices,
  Report,
  ReportOptions,
  TargetMode,
} from '../../shared/types';
import { useControllerState } from '../hooks/useControllerState';
import { InfoIcon } from '../icons';
import { isCalcError, type StepId } from '../types';
import { compareDecimalStrings, isValidDecimalString } from '../utils/decimalCompare';
import { HeaderBar } from './HeaderBar';
import { Step1Upload } from './Step1Upload';
import { type SelectableItem, Step2Assignment } from './Step2Assignment';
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
    useTotal: false,
    assignmentKeys: [],
    targetEnabled: true,
    targetMode: 'percent',
    targetValue: '70',
    targetRate: '70',
    anonymize: false,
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

  const selectableItems: SelectableItem[] = useMemo(() => {
    if (!merged) return [];
    const kindByKey = new Map<string, AssignmentKind>(
      merged.assignments.map((assignment) => [assignment.key, assignment.kind ?? 'assignment']),
    );
    return controller.listAssignments().map((option) => ({
      ...option,
      kind: kindByKey.get(option.key) ?? 'assignment',
    }));
  }, [controller, merged]);

  const hasTotalItem = useMemo(
    () => selectableItems.some((item) => item.kind === 'total'),
    [selectableItems],
  );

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
    selectableItems.length > 0 &&
    !hasBlockingIssues;

  const selectedItems = useMemo(() => {
    if (options.useTotal) return [];
    const byKey = new Map(selectableItems.map((item) => [item.key, item]));
    return options.assignmentKeys
      .map((key) => byKey.get(key))
      .filter((item): item is SelectableItem => item !== undefined && item.kind !== 'total');
  }, [options.useTotal, options.assignmentKeys, selectableItems]);

  const hasValidSelection = options.useTotal ? hasTotalItem : selectedItems.length > 0;
  const step3Unlocked = step2Unlocked && hasValidSelection;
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

  // Determine whether Points mode is allowed for the current selection (no JS floats).
  const { pointsModeAllowed, pointsBasis, pointsDisabledReason } = useMemo(() => {
    if (options.useTotal) {
      return {
        pointsModeAllowed: false,
        pointsBasis: '100',
        pointsDisabledReason: ui.targets.pointsDisabledPercentOnly,
      };
    }
    if (selectedItems.length === 0) {
      return {
        pointsModeAllowed: true,
        pointsBasis: null,
        pointsDisabledReason: null,
      };
    }
    if (selectedItems.some((item) => item.kind === 'category')) {
      return {
        pointsModeAllowed: false,
        pointsBasis: '100',
        pointsDisabledReason:
          selectedItems.length === 1
            ? ui.targets.pointsDisabledPercentOnly
            : ui.targets.pointsDisabledMixedBasis,
      };
    }
    const firstPoints = selectedItems[0].pointsPossible;
    if (firstPoints === null) {
      return {
        pointsModeAllowed: true,
        pointsBasis: null,
        pointsDisabledReason: null,
      };
    }
    const allSamePoints = selectedItems.every(
      (item) =>
        item.pointsPossible !== null &&
        compareDecimalStrings(item.pointsPossible, firstPoints) === 0,
    );
    if (!allSamePoints) {
      return {
        pointsModeAllowed: false,
        pointsBasis: '100',
        pointsDisabledReason: ui.targets.pointsDisabledMixedBasis,
      };
    }
    return {
      pointsModeAllowed: true,
      pointsBasis: firstPoints,
      pointsDisabledReason: null,
    };
  }, [options.useTotal, selectedItems]);

  const effectiveOptions: ReportOptions = useMemo(() => {
    if (!pointsModeAllowed && options.targetMode === 'points') {
      return { ...options, targetMode: 'percent' };
    }
    return options;
  }, [options, pointsModeAllowed]);

  const targetWarnings = useMemo(() => {
    if (!step3Unlocked || !effectiveOptions.targetEnabled) return [];
    return controller.checkTarget(effectiveOptions);
  }, [controller, effectiveOptions, step3Unlocked]);

  const targetEquivalent = useMemo(() => {
    if (!step3Unlocked || !effectiveOptions.targetEnabled || !pointsModeAllowed) return null;
    const referenceKey = effectiveOptions.assignmentKeys[0];
    if (!referenceKey) return null;
    return controller.targetEquivalent(
      referenceKey,
      effectiveOptions.targetMode,
      effectiveOptions.targetValue,
    );
  }, [controller, effectiveOptions, pointsModeAllowed, step3Unlocked]);

  const hasBlockingTargetError = useMemo(() => {
    if (!effectiveOptions.targetEnabled) return false;
    const trimmed = effectiveOptions.targetValue.trim();
    if (trimmed.length === 0 || !isValidDecimalString(trimmed)) return true;
    return targetWarnings.some((w) => w.severity === 'blocking');
  }, [effectiveOptions.targetEnabled, effectiveOptions.targetValue, targetWarnings]);

  // Live preview computed strictly by the controller (shared calculator — zero UI math).
  const preview: Report | CalcError | null = useMemo(() => {
    if (!step3Unlocked) return null;
    return controller.preview(effectiveOptions);
  }, [controller, effectiveOptions, step3Unlocked]);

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

  const selectedSummary = useMemo(() => {
    if (options.useTotal) {
      return { title: ui.targets.selectedSummaryTotal, detail: undefined };
    }
    if (selectedItems.length === 1) {
      return { title: selectedItems[0].name, detail: undefined };
    }
    const names = selectedItems.map((item) => item.name);
    const detail =
      names.length <= 3
        ? names.join(', ')
        : `${names.slice(0, 3).join(', ')} (+${names.length - 3})`;
    return {
      title: ui.targets.selectedSummaryMultiple(selectedItems.length),
      detail,
    };
  }, [options.useTotal, selectedItems]);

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

  const pruneMissingSelections = useCallback(
    (availableKeys: Set<string>, hasTotal: boolean) => {
      setOptions((prev) => ({
        ...prev,
        useTotal: prev.useTotal && hasTotal,
        assignmentKeys: prev.assignmentKeys.filter((key) => availableKeys.has(key)),
      }));
    },
    [],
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
      const remaining = latest.merged?.assignments ?? [];
      pruneMissingSelections(
        new Set(remaining.filter((a) => a.kind !== 'total').map((a) => a.key)),
        remaining.some((a) => a.kind === 'total'),
      );
      announce(ui.upload.removed(fileName));
    },
    [controller, pruneMissingSelections, announce],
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

      const remaining = controller.getState().merged?.assignments ?? [];
      pruneMissingSelections(
        new Set(remaining.filter((a) => a.kind !== 'total').map((a) => a.key)),
        remaining.some((a) => a.kind === 'total'),
      );
    },
    [choices, controller, pruneMissingSelections],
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

  const handleChangeUseTotal = useCallback((useTotal: boolean) => {
    setDownloadError(null);
    setOptions((prev) => ({
      ...prev,
      useTotal,
      targetMode: useTotal ? 'percent' : prev.targetMode,
    }));
  }, []);

  const handleToggleItem = useCallback((key: string) => {
    setDownloadError(null);
    setOptions((prev) => {
      const exists = prev.assignmentKeys.includes(key);
      const nextKeys = exists
        ? prev.assignmentKeys.filter((k) => k !== key)
        : [...prev.assignmentKeys, key];
      return {
        ...prev,
        useTotal: false,
        assignmentKeys: nextKeys,
      };
    });
  }, []);

  const handleClearSelection = useCallback(() => {
    setDownloadError(null);
    setOptions((prev) => ({ ...prev, assignmentKeys: [] }));
  }, []);

  const handleChangeTargetMode = useCallback(
    (nextMode: TargetMode) => {
      if (nextMode === effectiveOptions.targetMode) return;
      if (nextMode === 'points' && !pointsModeAllowed) return;
      const referenceKey = effectiveOptions.assignmentKeys[0];
      const converted = referenceKey
        ? controller.targetEquivalent(
            referenceKey,
            effectiveOptions.targetMode,
            effectiveOptions.targetValue,
            'full',
          )
        : null;
      setOptions((prev) => ({
        ...prev,
        targetMode: nextMode,
        targetValue: converted ?? prev.targetValue,
      }));
    },
    [
      controller,
      effectiveOptions.assignmentKeys,
      effectiveOptions.targetMode,
      effectiveOptions.targetValue,
      pointsModeAllowed,
    ],
  );

  const handleDownloadPdf = useCallback(async () => {
    if (!preview || isCalcError(preview) || isDownloading || hasBlockingTargetError) return;
    setIsDownloading(true);
    setDownloadError(null);
    try {
      await controller.downloadPdf(effectiveOptions);
      announce(ui.preview.downloaded);
    } catch {
      setDownloadError(ui.preview.downloadFailed);
    } finally {
      setIsDownloading(false);
    }
  }, [controller, effectiveOptions, preview, isDownloading, hasBlockingTargetError, announce]);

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
            items={selectableItems}
            useTotal={options.useTotal}
            selectedKeys={options.assignmentKeys}
            headingRef={step2HeadingRef}
            onChangeUseTotal={handleChangeUseTotal}
            onToggleItem={handleToggleItem}
            onClearSelection={handleClearSelection}
            onBack={() => handleSelectStep(1)}
            onContinue={() => handleSelectStep(3)}
          />
        )}

        {(effectiveStep === 3 || effectiveStep === 4) && hasValidSelection && (
          <div className="workspace-split">
            <Step3Options
              selectedSummaryTitle={selectedSummary.title}
              selectedSummaryDetail={selectedSummary.detail}
              pointsBasis={pointsBasis}
              pointsModeAllowed={pointsModeAllowed}
              pointsDisabledReason={pointsDisabledReason}
              options={effectiveOptions}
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
