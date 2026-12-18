export const escape = (text: string): string => text.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);

export const date = (day: string): string => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });

/** 'a', 'a and b' or 'a, b and c'. */
export const list = (items: string[]): string => items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items.join('');

const style = `
  :root { color-scheme: light dark; --ink: #1c2530; --quiet: #5b6875; --line: #d9dee4; --paper: #fff; --accent: #0b5cad; --done: #1d7a46; --warn: #a8480c; --late: #b3261e; }
  @media (prefers-color-scheme: dark) { :root { --ink: #e8ecf0; --quiet: #9aa7b4; --line: #333c46; --paper: #14191f; --accent: #7db8f5; --done: #6fcf97; --warn: #f0a868; --late: #ff8a80; } }
  body { margin: 0; padding: 24px 16px 48px; font: 16px/1.5 system-ui, sans-serif; color: var(--ink); background: var(--paper); }
  main { max-width: 640px; margin: 0 auto; }
  h1 { margin: 0 0 16px; font-size: 26px; line-height: 1.25; overflow-wrap: anywhere; }
  h2 { margin: 32px 0 8px; font-size: 18px; }
  p { margin: 0 0 16px; }
  a { color: var(--accent); }
  ul, ol, dl { margin: 0; padding: 0; list-style: none; }
  li, .row { padding: 12px 0; border-top: 1px solid var(--line); }
  dt { font-weight: 600; }
  dd { margin: 0; color: var(--quiet); }
  .files a { font-weight: 600; overflow-wrap: anywhere; }
  details { border-top: 1px solid var(--line); }
  summary { padding: 12px 0; color: var(--accent); cursor: pointer; }
  .files span { display: block; color: var(--quiet); }
  .facts .row { display: flex; gap: 16px; }
  .facts dt { flex: 0 0 96px; font-weight: 400; color: var(--quiet); }
  .facts dd { color: var(--ink); overflow-wrap: anywhere; }
  .field { padding: 12px 0; border-top: 1px solid var(--line); }
  .pair { display: grid; grid-template-columns: 1fr auto; gap: 0 16px; }
  .pair .source { grid-column: 1 / -1; }
  label { display: block; font-weight: 600; }
  input, select { box-sizing: border-box; width: 100%; min-width: 0; padding: 8px; font: inherit; color: var(--ink); background: var(--paper); border: 1px solid var(--line); border-radius: 6px; }
  .source { margin: 4px 0 0; color: var(--quiet); font-size: 14px; overflow-wrap: anywhere; }
  .notice { padding: 12px; border: 1px solid var(--line); border-left: 4px solid var(--accent); border-radius: 6px; }
  .actions { display: flex; flex-wrap: wrap; gap: 12px; margin: 16px 0 0; }
  button { padding: 10px 16px; font: inherit; font-weight: 600; color: var(--paper); background: var(--accent); border: 1px solid var(--accent); border-radius: 6px; cursor: pointer; }
  button.quiet { color: var(--accent); background: var(--paper); }
  .deadline { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 16px; }
  .left { color: var(--quiet); }
  .missed { color: var(--late); font-weight: 600; }
  .done { color: var(--done); }
  .current { font-weight: 600; }
  .upcoming { color: var(--quiet); }
  .task span { display: block; color: var(--quiet); overflow-wrap: anywhere; }
  .task p { margin: 4px 0; }
  .task em { font-style: normal; font-size: 13px; padding: 1px 8px; border: 1px solid var(--warn); border-radius: 999px; color: var(--warn); white-space: nowrap; }
  .finished strong { font-weight: 400; text-decoration: line-through; }
  .task .next { border: 0; padding: 0; font-size: inherit; color: var(--accent); }
  summary { padding: 12px 0; border-top: 1px solid var(--line); color: var(--accent); cursor: pointer; }
  .problem { margin: 16px 0 0; color: var(--warn); font-weight: 600; }
  .task form { margin: 8px 0 0; }
  .risks em { font-style: normal; font-size: 13px; padding: 1px 8px; border: 1px solid; border-radius: 999px; white-space: nowrap; }
  .risks .at-risk { color: var(--warn); }
  .risks .watch { color: var(--accent); }
  .risks .on-track { color: var(--done); }
  .estoppel { margin: 12px 0 0; padding: 12px; border: 1px solid var(--line); border-radius: 6px; }
  .estoppel h3 { margin: 0; font-size: 16px; overflow-wrap: anywhere; }
  .read { margin: 8px 0 0; }
  .task .problem { margin: 8px 0 0; }
  .clear { margin: 24px 0 0; border-left-color: var(--done); font-weight: 600; }
`;

export const layout = (title: string, body: string): string => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>${style}</style>
</head>
<body>
<main>
${body}
</main>
</body>
</html>
`;
