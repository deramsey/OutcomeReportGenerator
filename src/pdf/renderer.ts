import type { Report } from '../shared/types';
import type { RenderPdf } from '../shared/modules';
import { renderReportTemplate } from './template';

export const renderPdf: RenderPdf = (report: Report) => renderReportTemplate(report);
