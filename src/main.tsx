import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createStubController, type StubFixture } from './app/stubs';
import { OutcomeReportApp } from './ui';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('The application root element is missing.');
}

function selectStubFixture(): StubFixture {
  const param = new URLSearchParams(window.location.search).get('fixture');
  if (param === 'named-sections' || param === 'not-met' || param === 'anonymized') {
    return param;
  }
  return 'anonymized';
}

const controller = createStubController(selectStubFixture());

createRoot(rootElement).render(
  <StrictMode>
    <OutcomeReportApp controller={controller} />
  </StrictMode>,
);
