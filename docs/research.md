# Residential title and escrow: domain research

Background for the "clear to close" product. It covers how a residential title and escrow file moves, who touches it, where it gets stuck, and what the incumbent software does. Figures marked *(reported)* come from industry coverage and should be checked against the original source before being quoted publicly.

## 1. The life of a file

A typical US residential purchase with a lender takes 30–45 days from contract to closing. The title company (sometimes called the title agent, or the escrow or settlement agent) is a neutral party. It makes sure the buyer gets clean ownership, the lender gets a valid first lien, and every dollar goes where it should.

| Stage | What happens | Main output |
|---|---|---|
| **Order intake** | An agent, lender or attorney sends the purchase contract. A processor opens the file and enters the property, parties, price, dates, lender and loan amount. Earnest money is receipted into escrow. | Open file and escrow ledger |
| **Title search** | An abstractor or search vendor pulls the chain of title, open mortgages, liens, judgments, taxes, easements, covenants and HOA records from county records and title plants. | Search package |
| **Examination and commitment** | An examiner reviews the search and issues the **title commitment**: Schedule A (proposed insured parties, amounts, vesting, legal description), **Schedule B-I requirements** (what must happen before the policy can be issued) and **Schedule B-II exceptions** (what the policy will not cover). | Title commitment |
| **Curative** | The team clears every B-I requirement: payoffs of existing mortgages, HOA estoppels, releases of old liens, satisfying judgments, probate or trust paperwork, corrective deeds, and affidavits for name variations. | Requirements cleared, with supporting documents |
| **Clear to close (CTC)** | Every requirement is met or will be met at closing, the lender has approved, and the numbers are final. | CTC status and closing scheduled |
| **Settlement statement** | The closer builds the ALTA settlement statement and reconciles it with the lender's Closing Disclosure: price, loan, payoffs, HOA dues and transfer fees, tax prorations, commissions, title premiums, recording fees and transfer taxes. | Final settlement statement and CD sign-off |
| **Closing and funding** | The parties sign (in person, mobile notary, hybrid or RON). The lender funds and the escrow officer disburses by wire. | Signed package and disbursements |
| **Recording** | The deed and the new mortgage are recorded with the county, often through e-recording. | Recorded documents |
| **Post-closing and policy** | The team confirms old mortgages were released, issues the owner's and lender's policies, and reconciles and closes the escrow account. | Policies issued and file closed |

## 2. Curative in detail (where files stall)

Curative is the long pole. ALTA's 2024 curative study found that most transactions need several curative steps *(reported)*.

- **Mortgage payoffs.** Request a payoff statement from each servicer, and get the borrower's authorization. Watch the good-through date and per-diem interest. After closing, chase the lien release. Getting releases of prior mortgages was named the top curative challenge by about 59% of respondents in ALTA's study *(reported)*.
- **HOA estoppels.** Find every association (there may be a master and a sub-association) and order the estoppel or resale certificate. Read dues, special assessments, delinquencies, transfer and capital-contribution fees, and any buyer-approval requirement. HOA items appear in roughly 57% of transactions *(reported)*. Bad news often arrives late because nobody knows the balance until the estoppel comes back.
- **Liens and judgments.** These include mechanic's liens, tax liens, municipal liens and code violations, child-support liens, and judgments against a seller or someone with a similar name. Each needs a payoff and release, a name affidavit ("not the same person"), a bond, or an exception.
- **Vesting and authority.** Problems here include deceased owners (probate or affidavit of heirship), trusts (certificate of trust), LLCs (operating agreement and authority resolution), powers of attorney, and divorce decrees.
- **Taxes and municipal items.** Current and delinquent taxes, utilities, and open permits.

## 3. Personas

| Persona | Job | Biggest pains |
|---|---|---|
| **Processor** | Opens files, orders search and payoffs, chases documents | Re-keying data from the contract, hundreds of status emails, tracking who owes what |
| **Examiner** | Reads the search and writes the commitment | Messy records, judgments against similar names, repetitive requirement drafting |
| **Closer / escrow officer** | Builds the settlement statement, runs closing, disburses | Last-minute payoff or HOA changes, CD balancing with the lender, wire fraud risk |
| **Manager / owner** | Throughput, margin, risk | No early warning on files about to slip, uneven workload, staffing swings with the market |
| **Buyer** | Wants keys on the date | Doesn't know what's happening or what's needed from them; fears wire fraud |
| **Lender / loan officer** | Needs a valid first lien and a clean CD | Chasing title for CTC; fee changes after the CD goes out |
| **Real estate agent** | Wants the deal to close on time | Status calls; learns about problems too late to fix them calmly |

Across the industry, closers rank unexpected delays as their top challenge. In a 2021 survey, about 60% named them first *(reported)*.

## 4. What the incumbents do

- **Qualia.** A cloud title and escrow platform with order management, a marketplace of vendor integrations, closing and e-signing, and a portal for buyers and agents. Its **Qualia Clear** agentic AI launched in September 2025, and Clear 2.0 followed in March 2026. Clear 2.0 adds email processing, specialized workflow agents and document extraction. The June 2026 *Clear Essentials* release bundles AI support, order opening and document processing into its Core product. Qualia publicly targets heavily automated closings, but that is a vendor projection.
- **SoftPro.** A long-established title production and closing system that agencies often run on their own servers or hosted. It has a deep forms and accounting engine and many integrations. Its 2026 announcements include more TitlePoint search options and e-recording integrations. AI mostly arrives through partners (for example, third-party AI search tools built around SoftPro) rather than a native agent.
- **ResWare.** A workflow-centric title and escrow system with configurable task automation and strong integrations. It is popular with larger and enterprise agencies. A 2026 connector lets ResWare data be queried from Microsoft Teams and Copilot.

**Gap.** The incumbents are **systems of record with AI bolted on**. They track tasks well, but humans still read every commitment, payoff letter and estoppel and decide what to do next. None of them puts "will this file close on time, and what exactly is blocking it?" at the center of the product.

## 5. Opportunities for an AI-native product

1. **Contract to open file in one step.** Read the purchase contract and create the file, with parties, property, price, dates and contingencies.
2. **Commitment to a curative plan.** Turn each B-I requirement into a task with an owner, a due date, a plain-English explanation and a drafted request.
3. **Read what comes back.** Payoff letters, estoppels and lien releases update the file amounts and close tasks automatically, with a human confirming.
4. **Risk radar.** Rank open files by their risk of missing closing, with reasons and the next best action.
5. **A status page parties actually understand.** Buyer, lender and agent each see progress and exactly what's needed from them, which cuts status calls.
6. **Settlement statement draft.** Build it from the extracted payoffs, HOA dues, prorations and fees, and flag differences from the Closing Disclosure.

## Sources

- [Qualia Clear Essentials press release](https://www.qualia.com/press-releases/qualia-launches-qualia-clear-essentials-bringing-ai-to-every-title-and-escrow-team/)
- [Introducing Qualia Clear 2.0](https://blog.qualia.com/introducing-qualia-clear-2-0-a-giant-step-toward-fully-automated-title/)
- [ALTA: Qualia launches agentic AI system](https://alta.org/news-and-publications/news/20250909-Qualia-Launches-New-Agentic-AI-System)
- [ALTA: InfoQuery Connector for Resware](https://alta.org/news-and-publications/news/20260331-InfoQuery-Connector-for-Resware-Now-Generally-Available)
- [SoftPro news (Oct 2026)](https://yespress.io/softpro)
- [HousingWire: RezeLink AI title search](https://www.housingwire.com/articles/rezelink-ai-platform-aims-to-accelerate-title-search-workflows/)
- [ALTA 2024 curative work study](https://www.alta.org/media/pdf/240506-ALTA-Title-Insurance-Curative-Work-Study-Report.pdf)
- [HousingWire: ALTA study on curative complexity](https://housingwire.com/articles/alta-study-title-production-complexity-curative-work)
- [ALTA: 2021 survey on closing delays](https://alta.org/news-and-publications/news/20211123-Survey-Unexpected-Closing-Delays-Hiring-Top-Challenges-in-2021)
- [Qualia: HOAs and closing delays](https://blog.qualia.com/hoas-and-closing-delays/)
