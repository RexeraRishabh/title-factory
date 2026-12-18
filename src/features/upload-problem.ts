import type { Feature } from '../feature.ts';
import { features } from './index.ts';

export const uploadProblem: Feature = {
  name: 'Upload problem',
  /** Why a document just added changed nothing, from whichever feature names the problem. */
  fileSection: ({ problem }) => {
    const words = problem && features.find(feature => feature.problems?.[problem])?.problems![problem];
    return `\n${words ? `<p class="problem">${words}</p>\n` : ''}`;
  },
};
