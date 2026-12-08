import { ui } from '../../shared/messages';
import { LockIcon } from '../icons';
import { UI_MICRO } from '../text';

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
            <span>{UI_MICRO.privacyPill}</span>
          </span>
        </div>

        <button
          type="button"
          className="btn btn--secondary"
          onClick={onStartOver}
          disabled={startOverDisabled}
        >
          {ui.startOver}
        </button>
      </div>
    </header>
  );
}
