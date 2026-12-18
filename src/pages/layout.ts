export const escape = (text: string): string => text.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);

export const date = (day: string): string => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });

const style = `
  :root { color-scheme: light dark; --ink: #1c2530; --quiet: #5b6875; --line: #d9dee4; --paper: #fff; --accent: #0b5cad; --done: #1d7a46; }
  @media (prefers-color-scheme: dark) { :root { --ink: #e8ecf0; --quiet: #9aa7b4; --line: #333c46; --paper: #14191f; --accent: #7db8f5; --done: #6fcf97; } }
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
  .files span { display: block; color: var(--quiet); }
  .facts .row { display: flex; gap: 16px; }
  .facts dt { flex: 0 0 96px; font-weight: 400; color: var(--quiet); }
  .facts dd { color: var(--ink); overflow-wrap: anywhere; }
  .done { color: var(--done); }
  .current { font-weight: 600; }
  .upcoming { color: var(--quiet); }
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
