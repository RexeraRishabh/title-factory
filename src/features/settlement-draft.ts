import { type Feature, html } from '../feature.ts';
import { draft } from '../settlement.ts';
import { fileAt, tasks } from '../store.ts';
import { date, escape, layout, list, money } from '../pages/layout.ts';

/** A signed amount as the statement shows it: a minus for a credit to the buyer or a charge to the seller. */
const amount = (value: number | null) => value === null ? '' : value < 0 ? `−${money(-value)}` : money(value);

export const settlementDraft: Feature = {
  name: 'Settlement draft',
  routes: [
    {
      method: 'GET', pattern: /^\/files\/(\d+)\/settlement$/, example: '/files/1001/settlement', handle: (request, response, match) => {
        const file = fileAt(match[1]!);
        if (!file) return;
        const { lines, buyer, seller, waiting } = draft(file, tasks.get(file.id) ?? []);
        const incomplete = waiting.length ? '<span class="incomplete">Incomplete</span>' : '';
        html(response, 200, layout(`Settlement statement draft — ${file.property} — Clear to Close`, `<p><a href="/files/${match[1]}">Back to the file</a></p>
<h1>Settlement statement draft</h1>
<p>${escape(file.property)} · closing ${date(file.closingDate)}</p>
${waiting.length ? `<p class="notice">Totals are incomplete. Waiting on ${escape(list(waiting))}.</p>\n` : ''}<table class="settlement">
<thead><tr><th>Line</th><th>Buyer pays</th><th>Seller gets</th></tr></thead>
<tbody>
${lines.map((line, at) => `<tr><td><span>${escape(line.label)}</span>${line.waiting ? '' : `<span class="source">${lines[at - 1]?.document === line.document ? '' : `${escape(line.document)}: `}${escape(line.snippet)}</span>`}</td>${line.waiting ? `<td colspan="2" class="waiting">Waiting on ${escape(line.waiting)}</td>` : `<td>${amount(line.buyer)}</td><td>${amount(line.seller)}</td>`}</tr>`).join('\n')}
</tbody>
<tfoot>
<tr><th>Cash due from buyer</th><td>${amount(buyer)}${incomplete}</td><td></td></tr>
<tr><th>Net proceeds to seller</th><td></td><td>${amount(seller)}${incomplete}</td></tr>
</tfoot>
</table>`));
      },
    },
  ],
  fileSection: ({ address }) => `<h2>Settlement statement</h2>
<p><a href="${address}/settlement">Open the settlement statement draft</a></p>`,
  styles: `
  .settlement { width: 100%; border-collapse: collapse; font-size: 15px; }
  .settlement th, .settlement td { padding: 10px 0 10px 8px; border-top: 1px solid var(--line); text-align: right; vertical-align: top; }
  .settlement th:first-child, .settlement td:first-child { padding-left: 0; text-align: left; overflow-wrap: anywhere; }
  .settlement td:not(:first-child) { white-space: nowrap; }
  .settlement tfoot th, .settlement tfoot td { font-weight: 600; border-top: 2px solid var(--ink); }
  .settlement .source { display: block; }
  .settlement .waiting { color: var(--warn); font-weight: 600; white-space: normal; }
  .incomplete { display: block; color: var(--warn); font-size: 13px; }`,
};
