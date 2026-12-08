import { ui } from '../../shared/messages';
import { LockIcon } from '../icons';

export interface HeaderBarProps {
  onStartOver: () => void;
  startOverDisabled?: boolean;
}

export function HeaderBar({ onStartOver, startOverDisabled = false }: HeaderBarProps) {
  return (
    <header className="app-header">
      <div className="app-header__inner">
        <div className="app-header__brand">
          <h1 className="app-header__title">{ui.appName}</h1>
          <span className="privacy-pill" title={ui.privacyNote}>
            <LockIcon size={13} className="privacy-pill__icon" />
            <span>{ui.aria.privacyBadge}</span>
          </span>
        </div>

        <div className="app-header__actions">
          <a
            href="/guide.html"
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn--ghost"
          >
            {ui.help}
            <span className="sr-only"> {ui.helpOpensNewTab}</span>
          </a>

          <button
            type="button"
            className="btn btn--secondary"
            onClick={onStartOver}
            disabled={startOverDisabled}
          >
            {ui.startOver}
          </button>
        </div>
      </div>
    </header>
  );
}
