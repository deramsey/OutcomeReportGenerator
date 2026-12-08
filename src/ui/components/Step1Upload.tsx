import { type ChangeEvent, type DragEvent, type RefObject, useRef, useState } from 'react';
import type { ControllerSnapshot } from '../../app/controller';
import { ui } from '../../shared/messages';
import type { MergeChoices, MergedClass } from '../../shared/types';
import { FileCsvIcon, TrashIcon, UploadIcon } from '../icons';
import { WarningList } from './WarningList';

const MAX_FILES = 10;

export interface Step1UploadProps {
  merged: MergedClass | null;
  files: ControllerSnapshot['files'];
  parseErrors: ControllerSnapshot['parseErrors'];
  choices: MergeChoices;
  isReading: boolean;
  canContinue: boolean;
  hasBlockingIssues: boolean;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onAddFiles: (files: File[]) => void;
  onRemoveFile: (fileName: string) => void;
  onToggleProposal: (proposalId: string, confirm: boolean) => void;
  onResolveConflict: (assignmentKey: string, pointsPossible: string) => void;
  onContinue: () => void;
}

export function Step1Upload({
  merged,
  files,
  parseErrors,
  choices,
  isReading,
  canContinue,
  hasBlockingIssues,
  headingRef,
  onAddFiles,
  onRemoveFile,
  onToggleProposal,
  onResolveConflict,
  onContinue,
}: Step1UploadProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const [isDragOver, setIsDragOver] = useState(false);

  const maxReached = files.length >= MAX_FILES;
  const warnings = merged?.warnings ?? [];

  function triggerFilePicker() {
    if (isReading || maxReached) return;
    fileInputRef.current?.click();
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    if (selected.length > 0) {
      onAddFiles(selected);
    }
  }

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (isReading || maxReached) return;
    dragDepthRef.current += 1;
    setIsDragOver(true);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragOver(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragOver(false);
    if (isReading || maxReached) return;

    const dropped = Array.from(event.dataTransfer.files);
    if (dropped.length > 0) {
      onAddFiles(dropped);
    }
  }

  const dropzoneClasses = ['dropzone'];
  if (isDragOver) dropzoneClasses.push('dropzone--dragover');
  if (isReading || maxReached) dropzoneClasses.push('dropzone--disabled');

  const combinedSections = Array.from(new Set(files.flatMap((f) => f.sections)));
  const combinedSectionLabel =
    combinedSections.length > 0 ? combinedSections.join(', ') : ui.aria.noSection;
  const combinedStudentCount =
    merged?.students.length ?? files.reduce((sum, f) => sum + f.studentCount, 0);

  return (
    <section className="step-container" aria-labelledby="step-1-heading">
      <div className="card">
        <div className="card__header">
          <h2 id="step-1-heading" ref={headingRef} tabIndex={-1} className="card__title">
            1. {ui.upload.heading}
          </h2>
          <p className="card__description">{ui.upload.help}</p>
        </div>

        <WarningList
          parseErrors={parseErrors}
          warnings={warnings}
          showHeading={warnings.length > 0 || parseErrors.length > 0}
        />

        <div
          className={dropzoneClasses.join(' ')}
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <span className="dropzone__icon" aria-hidden="true">
            <UploadIcon size={22} />
          </span>

          <p className="dropzone__title">
            {isReading
              ? ui.upload.reading
              : isDragOver
                ? ui.upload.dropActive
                : maxReached
                  ? ui.aria.maxFilesReached
                  : ui.upload.dropPrompt}
          </p>

          <p className="dropzone__hint">{ui.privacyNote}</p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            multiple
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={handleFileChange}
          />

          <button
            type="button"
            className={files.length > 0 ? 'btn btn--secondary' : 'btn btn--primary'}
            onClick={triggerFilePicker}
            disabled={isReading || maxReached}
            aria-busy={isReading || undefined}
          >
            <UploadIcon size={16} />
            <span>{files.length > 0 ? ui.aria.addMoreFiles : ui.upload.chooseButton}</span>
          </button>
        </div>

        {files.length > 0 && (
          <div>
            <div className="file-summary-bar">
              <h3 className="file-summary-bar__heading">
                {ui.upload.listHeading} ({files.length})
              </h3>
              <p className="file-summary-bar__meta" role="status" aria-live="polite">
                {ui.upload.fileSummary(combinedSectionLabel, combinedStudentCount)}
              </p>
            </div>

            <ul className="file-list">
              {files.map((file) => {
                const sectionText =
                  file.sections.length > 0 ? file.sections.join(', ') : ui.aria.noSection;
                return (
                  <li key={file.fileName} className="file-item">
                    <div className="file-item__info">
                      <FileCsvIcon className="file-item__icon" size={18} />
                      <div className="file-item__text">
                        <p className="file-item__name">{file.fileName}</p>
                        <div className="file-item__meta">
                          <span className="tabular-nums">
                            {ui.upload.fileSummary(sectionText, file.studentCount)}
                          </span>
                          {file.excludedTestStudent && (
                            <span className="chip">{ui.aria.testStudentExcluded}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn btn--danger-ghost btn--sm"
                      aria-label={ui.upload.remove(file.fileName)}
                      onClick={() => onRemoveFile(file.fileName)}
                      disabled={isReading}
                    >
                      <TrashIcon size={15} />
                      <span>{ui.aria.remove}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {merged && merged.proposals.length > 0 && (
          <div className="resolution-section" aria-labelledby="proposals-heading">
            <h3 id="proposals-heading" className="resolution-section__title">
              {ui.upload.warningsHeading}
            </h3>

            <ul className="resolution-list">
              {merged.proposals.map((proposal) => {
                const isConfirmed = choices.confirmedMatches.includes(proposal.id);
                return (
                  <li key={proposal.id} className="resolution-card">
                    <div className="resolution-card__header">
                      <p className="resolution-card__name">{proposal.name}</p>
                      {proposal.pointsPossible !== null && (
                        <span className="chip tabular-nums">
                          {proposal.pointsPossible} {ui.aria.pointsShort}
                        </span>
                      )}
                    </div>

                    <ul className="resolution-card__sources">
                      {proposal.members.map((member) => (
                        <li key={`${member.file}-${member.header}`}>
                          {member.file}: {member.header}
                        </li>
                      ))}
                    </ul>

                    <div className="resolution-card__actions">
                      <button
                        type="button"
                        className={
                          isConfirmed ? 'btn btn--primary btn--sm' : 'btn btn--secondary btn--sm'
                        }
                        aria-pressed={isConfirmed}
                        onClick={() => onToggleProposal(proposal.id, true)}
                      >
                        {ui.upload.confirmMatch}
                      </button>
                      <button
                        type="button"
                        className={
                          !isConfirmed ? 'btn btn--primary btn--sm' : 'btn btn--secondary btn--sm'
                        }
                        aria-pressed={!isConfirmed}
                        onClick={() => onToggleProposal(proposal.id, false)}
                      >
                        {ui.upload.keepSeparate}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {merged && merged.conflicts.length > 0 && (
          <div className="resolution-section" aria-labelledby="conflicts-heading">
            <h3 id="conflicts-heading" className="resolution-section__title">
              {ui.upload.warningsHeading}
            </h3>

            <ul className="resolution-list">
              {merged.conflicts.map((conflict) => {
                const chosenValue = choices.pointsPossible[conflict.assignmentKey];
                return (
                  <li
                    key={conflict.assignmentKey}
                    className="resolution-card resolution-card--blocking"
                  >
                    <fieldset className="fieldset">
                      <legend className="resolution-card__name">
                        {ui.upload.pickPoints(conflict.name)}
                      </legend>
                      <div className="radio-group" style={{ marginTop: '0.5rem' }}>
                        {conflict.options.map((opt) => {
                          const inputId = `conflict-${conflict.assignmentKey}-${opt.file}-${opt.pointsPossible}`;
                          const isChecked = chosenValue === opt.pointsPossible;
                          return (
                            <label key={inputId} htmlFor={inputId} className="radio-card">
                              <input
                                id={inputId}
                                type="radio"
                                name={`conflict-${conflict.assignmentKey}`}
                                value={opt.pointsPossible}
                                checked={isChecked}
                                onChange={() =>
                                  onResolveConflict(conflict.assignmentKey, opt.pointsPossible)
                                }
                                className="radio-card__input"
                              />
                              <span className="radio-card__title tabular-nums">
                                {opt.pointsPossible} {ui.aria.pointsShort} ({opt.file})
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </fieldset>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {files.length > 0 && (
          <div className="card__footer">
            <span className="field__help">
              {hasBlockingIssues ? ui.upload.blockedUntilResolved : ''}
            </span>
            <button
              type="button"
              className="btn btn--primary"
              onClick={onContinue}
              disabled={!canContinue}
            >
              {ui.next}: {ui.steps.assignment}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
