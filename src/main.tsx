import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createController, type ReportController } from './app/controller';
import { OutcomeReportApp } from './ui';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('The application root element is missing.');
}

const root = createRoot(rootElement);

function render(controller: ReportController) {
  root.render(
    <StrictMode>
      <OutcomeReportApp controller={controller} />
    </StrictMode>,
  );
}

const fixture = new URLSearchParams(window.location.search).get('fixture');
if (fixture === null) {
  render(createController());
} else {
  void import('./app/stubs').then(({ createStubController }) => {
    render(createStubController(fixture === 'named-sections' || fixture === 'not-met' ? fixture : 'anonymized'));
  });
}
