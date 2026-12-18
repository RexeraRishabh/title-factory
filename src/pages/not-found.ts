import { layout } from './layout.ts';

export const notFoundPage = (): string => layout('Page not found — Clear to Close', `<h1>Page not found</h1>
<p><a href="/">Go back to the list of files.</a></p>`);
