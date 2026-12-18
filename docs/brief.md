# Product brief: Clear to Close

An AI-native workspace that gets residential title and escrow files to "clear to close" faster, with fewer surprises. Background is in [research.md](research.md).

## Problem

A residential closing takes 30–45 days, mostly spent waiting on curative: payoffs, HOA estoppels, liens, judgments and vesting fixes. A person reads every contract, commitment, payoff letter and estoppel, re-keys the numbers, and decides what to do next. Problems such as a special assessment or an expired payoff surface days before closing, when fixing them is stressful. Buyers, lenders and agents call for status because nothing tells them.

Incumbent systems such as Qualia, SoftPro and ResWare are systems of record with AI added on. They track tasks, but they don't answer the two questions everyone asks: **will this file close on time, and what exactly is blocking it?**

## Users

- **Primary: processors and closers.** They open files, chase documents, clear requirements and build the settlement statement. They want less typing and no last-minute surprises.
- **Secondary: managers.** They want to see which files are at risk and why, early enough to act.
- **External: buyers, lenders and real estate agents.** They want a plain status and a short list of what's needed from them.

## The product

1. **Drop in a contract and get a file.** AI reads the purchase contract PDF and creates the file: property, parties, price, key dates and contingencies. A person confirms the result.
2. **Drop in a commitment and get a plan.** Each Schedule B-I requirement becomes a task with an owner, a due date, a plain-English explanation and a drafted request.
3. **Curative tasks that read their own replies.**
   - Payoff: draft the request, read the payoff letter, record the amount, good-through date and per diem.
   - HOA estoppel: draft the request, read the estoppel, record dues, assessments and transfer fees.
   - Liens and judgments: explain each one and the step needed to clear it.
4. **Risk radar.** All open files ranked by risk of missing closing, each with the reason and the next action.
5. **Client tracker.** A shareable status page for the buyer, lender and agent, showing progress and what's needed from each of them.
6. **Settlement statement draft.** Built from the extracted payoffs, HOA dues, tax proration and fees, with every number linked to its source document.

The file moves through these states: **opened → search → commitment → curative → clear to close → closed → recorded**.

## Principles

- **A person confirms; AI does the reading and drafting.** Every extracted number shows where it came from and can be corrected in one click.
- **Calm by default.** The file page shows what's done, what's blocking, and the next step.
- **Plain English.** Write "The seller's old mortgage must be paid off at closing", not "Req. 4: Satisfaction of instrument #2019-123456".
- **Demo-ready.** Ten made-up sample files at different stages; no real customer data.

## What success looks like

- **Speed to file.** A contract becomes a confirmed file in under 2 minutes.
- **Requirements coverage.** At least 90% of B-I requirements on sample commitments become correct, understandable tasks.
- **Extraction accuracy.** Payoff and estoppel amounts match the source document, and the user corrects fewer than 1 in 10 fields.
- **Early warning.** The risk radar flags at-risk sample files with a correct reason, at least 5 days before closing.
- **Fewer status calls.** A buyer, lender or agent can tell what's needed from them from the tracker alone.
- **Quality.** Every user-facing feature has a browser test of its main path, and coverage is reported for each feature.

## Current bets

1. **Reading documents is the bottleneck, not tracking tasks.** If AI reliably reads contracts, commitments, payoff letters and estoppels, most curative work turns into confirming.
2. **Risk beats a task list.** A ranked view of "at risk, here's why" is more valuable to managers and closers than another checklist.
3. **Explaining requirements builds trust.** Plain-English explanations make both staff and clients more confident and reduce back-and-forth.
4. **The tracker drives growth.** Agents and lenders who see a great status page will ask for it.

## Out of scope (for now)

- Moving money (wires and disbursement), title policy issuance, underwriter integrations, and live county-record search.
- Real payoff, HOA or e-recording vendor integrations: requests are drafted, replies uploaded.
- Commercial transactions and refinance-only workflows.

## Open questions

- Should AI send requests itself, or draft them for a person?
- What evidence makes a closer trust an extracted payoff amount at a glance?
- Which risk signals matter most: days to closing, open requirements, late replies, or amount changes?
- How should master and sub-association estoppels, and HOA buyer-approval requirements, be modeled?
- What should the tracker show or hide for each party?
