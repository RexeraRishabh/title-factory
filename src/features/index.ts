import type { Feature } from '../feature.ts';
import { assignedCloser } from './assigned-closer.ts';
import { clientTracker } from './client-tracker.ts';
import { commitmentTasks } from './commitment-tasks.ts';
import { contingencyDeadlines } from './contingency-deadlines.ts';
import { filePageFeature } from './file-page.ts';
import { hoaEstoppel } from './hoa-estoppel.ts';
import { home } from './home.ts';
import { lienExplanations } from './lien-explanations.ts';
import { newFile } from './new-file.ts';
import { payoffLetter } from './payoff-letter.ts';
import { requestDrafts } from './request-drafts.ts';
import { riskRadar } from './risk-radar.ts';
import { settlementDraft } from './settlement-draft.ts';
import { taxBill } from './tax-bill.ts';
import { uploadProblem } from './upload-problem.ts';
import { version } from './version.ts';

/** Every feature, in the order their sections appear on the file page; features without a section can go anywhere. */
export const features: Feature[] = [
  assignedCloser,
  contingencyDeadlines,
  newFile,
  uploadProblem,
  requestDrafts,
  hoaEstoppel,
  commitmentTasks,
  lienExplanations,
  payoffLetter,
  taxBill,
  settlementDraft,
  filePageFeature,
  clientTracker,
  home,
  riskRadar,
  version,
];
