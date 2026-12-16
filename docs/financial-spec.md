# Personal finance calculations and comparisons

Maintained specification for individual Australian clients. First drafted on 10 December 2026.

Check the [acceptance record](acceptance.md) for implementation status, known differences and reproduction steps. Example rates and amounts illustrate the algorithms. Each implementation records the dates and scope of its policy assumptions.

An adviser comparing an Actual with a Plan should be able to match an asset, see the balance difference and trace it to a transaction, assumption or tax charge. The requirements below describe target behaviour. Check the evidence for each feature before relying on it.

### Time-limited retirement spending

Enter each additional annual amount in purchasing power at the file date. Retirement year 1 starts on the retirement date. Include the start year and exclude the year equal to the start year plus the duration. Sum active goals, add any one-off cost in year 1, then apply inflation before funding the budget and calculating shortfalls. Annual output separates base spending, additional goals and one-off costs. The funding chart shows amounts spent. The withdrawal breakdown shows actual account debits. Excess compulsory withdrawals can remain in cash. See the [annual regression checks](acceptance.md).

When balance dates differ, the annual budget and funding charts accept an assumed average annual inflation rate between those dates. Divide each projection by its annual price factor to recover file-date amounts, then convert to the later date using `(1 + r) ^ (days apart / 365.2425)`, where `r` is the annual rate as a decimal. The adviser supplies this scenario assumption. With no assumption, keep each side's price date. The same retirement year may cover different calendar dates if retirement starts differ. Label each column with its year-end date.

### Reconcile opening balances for one client

All amounts are in AUD. Include only the client's share, using their confirmed personal liability for the loan. Keep the original balances and ownership percentages.

| Item | Evidence | Share of net worth |
| --- | --- | ---: |
| Transaction account | Personal account balance | 50,000 |
| Mortgage offset | Available personal balance | 10,000 |
| Term deposit | Principal before maturity | 20,000 |
| Property | 50% of a market value of 600,000 | 300,000 |
| Investments | Market value of the client's share | 30,000 |
| Super | Client's fund balance | 100,000 |
| Loan | Personal liability | −180,000 |
| Net worth | Assets of 510,000 less liabilities of 180,000 | 330,000 |

### Check a Plan

Create a Plan from this Actual. Move 10,000 from the bank account to the offset. The bank balance falls to 40,000 and the offset rises to 20,000. Loan principal stays at 180,000 and same-day net worth stays at 330,000. Expand the rows and totals to trace both legs of the transfer. Recognise subsequent interest differences in the period they arise.

The ten sections cover common fields, deposits, debt, property, investments, Super, cash flows, retirement, tax and desktop acceptance checks.

## 1. Common fields and calculation conventions

Give each account, property, loan and independent holding its own row. Align dates, currencies, ownership and valuation bases before comparing amounts.

| Field | Entry and calculation rules |
| --- | --- |
| File and source | Keep File kind, As at date, Record ID, Version, Source and Verified on. Retain source record IDs on copy. Save each file independently. Prohibit cross-client references. |
| Amount and ownership | Amount basis distinguishes whole amounts from client shares. Multiply a whole amount by the ownership percentage. Use an allocated amount directly. Record confirmed debt or an explicit split, including joint liability. |
| Dates and currencies | Retain original amount and currency, valuation date, exchange rate and rate date. Show AUD equivalents. Convert assets at their valuation dates and cash flows at transaction dates. Include currency movements in valuation differences. |
| Opening balances and events | Record date, amount, source, destination, fees, tax treatment and linking ID for each event. Include postings through the balance date. Roll forward using only subsequent applicable events. |
| Evidence and status | Distinguish Statement, Estimate, Assumption and Pending. Store missing values separately from confirmed zeros. Block only dependent results and retain known amounts. |
| Timing and precision | Preserve original frequencies and actual dates. Post monthly, quarterly, annual and one-off events when due. Weekly pay × 52 ÷ 12 gives a monthly average. Build the actual calendar from pay dates. |

### Compare Actual and Plan on a consistent basis

Actual records transactions, statement balances and known contracts. Start a Plan blank or from another file and record planned dates, strategy and sources of assumptions. Compare opening positions at their respective file dates. To measure variance, align a projected Plan value with a later Actual at the same date. Show dates in the headers.

Use high-precision Decimal values internally. Settle to cents by transaction or product terms, then round for display. Share a single event ID across modules for transfers. Classify interest, fees, external income and taxes separately.

## 2. Bank accounts, deposits and liquidity

Separate transaction accounts, savings accounts, offsets and term deposits. Show same-day access, reserved amounts and the cost of early withdrawal.

| Account | Actual evidence | Plan assumptions and calculations |
| --- | --- | --- |
| Transaction and savings | Holder, available and ledger balances, statement date, reserves, interest rate, tier conditions, payment frequency and receiving account. | Calculate interest on qualifying balances daily or by contract period. Distinguish nominal and effective annual rates. Post wages, transfers, withdrawals, interest and fees separately. |
| Mortgage offset | Cash balance, offset percentage, linked loan, effective date and fees. | Show principal and cash separately. Allocate eligible accounts by contract. Use each balance once per day and cap the offset at eligible principal. |
| Term deposit | Principal, start and maturity dates, rate, accrual convention, payment frequency, interest destination and early exit terms. | At maturity, pay the bank, renew principal or renew principal plus interest. Separate interest from returned principal. Specify the next rate and mark unknown renewal terms pending. |

### Calculation checks

Available cash equals accessible bank and offset balances less reserves. Separate accrued unpaid interest from posted interest. Use the ledger balance directly if the statement includes interest. Show negative cash as a funding gap. Recognise an overdraft liability only when agreed.

Assume simple interest over a full year, one payment at maturity and no tax or fees. A deposit of 10,000 at 5% returns 10,500. Transfer 10,000 of principal to the bank and recognise 500 as income. Net worth rises by 500.

A loan may accrue daily interest on the balance after offsets. Use product terms for deposit payment cycles, early access and maturity. [Mortgage offsets](https://moneysmart.gov.au/home-loans/mortgage-offset-accounts) and [term deposits](https://moneysmart.gov.au/investments-paying-interest/term-deposits)

## 3. Mortgages, other loans and credit cards

Produce a schedule for each loan. Split actual repayments into principal, interest and fees from statements. Use the same fields and funding links in the Plan.

| Input or branch | Calculation and output |
| --- | --- |
| Common fields | Outstanding principal, Interest rate, Rate type, Payment, Frequency, Remaining term, Repayment account and Linked asset. Show unpaid interest and fees separately. Credit limits are for reference. |
| Principal and interest | With constant periodic rate r, n periods remaining and principal P, payment = P × r ÷ [1 − (1+r)⁻ⁿ]. At zero interest use P ÷ n. Prefer the contractual payment. Use calendar dates and the contractual divisor for daily accrual. |
| Offsets and variable rates | Daily interest base = max(0, principal − eligible offset). Accrue at the daily applicable rate using the day count. Apply new terms from the repricing date. Use explicit scenario assumptions for unknown rates. |
| Interest-only and extra payments | Record the interest-only end date, subsequent term and rate. Allocate interest, fees and principal by contract. Cap extra principal at the repayable amount. Stop payments on payoff and reallocate surplus. |
| Cards and overdrafts | Record statement balance, due date, payment, rate, interest-free terms and fees. Purchases raise debt and count once as spending. Repayments reduce bank cash and debt. Separate limit increases and available redraw. |

### Acceptance examples

Start with a 12,000 interest-free loan and 12,000 cash. After 12 monthly payments of 1,000 both balances reach zero and net worth is unchanged. Moving 10,000 into a 100% offset saves about 1.64 in one full day at 6% annually on a 365-day basis with sufficient principal.

Record loan purpose separately from collateral. For mixed use, retain each purpose, private share and evidence. Include only confirmed deductible interest in tax calculations.

## 4. Homes and rental properties

Assign a stable ID to each property. Reference it from loans, rent, expenses and sales. Keep two rentals as separate records before aggregating them for one client.

| Information | Use |
| --- | --- |
| Identity and valuation | Property use, address or short name, valuation source and date, market value, ownership and acquisition date. Derive the personal share from the whole value and record personal debt separately. |
| Operations | Enter gross rent, letting and vacancy periods, management fees, repairs, insurance, council rates and payment account by transaction or contract. Keep gross, personal and net settlement amounts. Count agent deductions once. |
| Tax evidence | Separate cost base, eligible acquisition and sale costs, capital improvements, deductible expenses, private use periods and capital works adjustments. Retain evidence, dates and review status for main residence and mixed use treatment. |
| Valuation and sale | Use a stated growth rate or future valuation. End ownership and rent on sale. Allocate proceeds, fees, loan discharge and bank cash at settlement. Verify the effective date for capital gains tax (CGT). |

### Three outcomes from one event

Include personal market value in assets. Personal equity equals that value less related personal loan principal. Deduct the mortgage once under liabilities in the overall balance sheet. Operating cash flow equals rent received less cash costs and actual repayments. Calculate taxable profit separately from attributed rent and allowable deductions.

Assume sole ownership, a sale at 660,000, eligible selling costs of 20,000, a historical cost base of 500,000 and debt of 180,000. Settlement cash before tax is 460,000. The gain before discounts is 140,000 ignoring other adjustments. Count selling costs once, in either cost base or net proceeds.

Use the client's ownership share for rental reporting. Keep acquisition and disposal costs and occupancy and letting periods to check full or partial exemptions. [ATO guidance on rental property sales](https://www.ato.gov.au/individuals-and-families/investments-and-assets/capital-gains-tax/property-and-capital-gains-tax/capital-gains-tax-when-selling-your-rental-property)

### Vehicles, valuables and other interests

For each Other assets record, capture type, personal share, realisable value, valuation source and date, linked loan and expected disposal costs. A Plan may set residual value, depreciation or sale date. For unlisted, trust or complex interests, record liquidity and a confirmed independent valuation where available. Show known subtotals if values are missing.

## 5. Shares, ETFs, managed funds and bonds

Aggregate valuations for multiple purchases of a product while retaining separate tax lots. Label total holding value, new capital during the period and the closing value of that new capital separately.

| Investment | Actual evidence | Plan calculation |
| --- | --- | --- |
| Shares | Ticker, account, units, dated price, cost lots, fees, cash dividends, franking credits and reinvestment choice. | Closing value = closing units × closing price. Link trades to cash and separate realised and unrealised changes. Pay dividends to a bank or buy new units as elected. |
| ETFs and managed funds | Units, price, acquisition fees, distribution dates, cash or reinvestment, annual tax statement and cost base adjustments. | Separate cash distributions from tax components. Choose either price growth plus distributions or a total return that includes them. |
| Bonds | Face value, quantity, purchase price, dated clean or dirty price, accrued interest, coupon rate, schedule and maturity. | Calculate coupons by contract. At maturity redeem face value, reduce the holding and add cash. Model floating rates, calls, credit losses and early sales separately. |

### Consistent investment inputs

Record the last available price as of valuation, currency, exchange rate, fees, trade dates and settlement account. Show the valuation date for stale prices. Enter 0% for deliberate zero growth and Pending for unconfirmed assumptions.

A 10,000 holding gains 500 in price and distributes 200. Ignore tax, fees and subsequent price changes. Taking cash leaves 10,500 invested and 200 in cash. Reinvesting leaves 10,700 invested and zero cash. Both total 10,700. A bond bought at 980 paying a 50 coupon and redeeming at 1,000 returns 1,050 in cash and gains 70 before tax and fees.

Australian investment income can include interest, dividends, fund distributions and related tax credits. Record bond market value, coupons and face value separately. [ATO investment income](https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/income-you-must-declare/investment-income) and [bond cash flows](https://moneysmart.gov.au/investments-paying-interest/what-are-bonds)

## 6. Super accumulation, transition and withdrawals

Identify the accumulation or retirement income phase for each fund account. Keep fund balances, personal spending cash and tax for the two taxpayers distinct.

| Field or event | Treatment in Actual and Plan |
| --- | --- |
| Opening position | Fund, Account type, Statement balance, As at, access date, portfolio, fees, insurance and available tax components. Record whether amounts already reflect taxes and fees. |
| Contributions | Track employer, salary sacrifice, intended personal deductions and ordinary after-tax contributions separately. Link payroll or bank to the receiving fund. Keep receipt date, financial year and personal deduction status. |
| Returns and costs | Use gross returns with explicit tax and fees or net returns with a statement of included costs. Post remaining administration fees, insurance and contributions tax to the fund. Match transfers between funds by event ID. |
| Retirement transition | Keep evidence of release conditions, amount transferred to retirement phase, start date, applicable rules for that year and transfer balance cap information. Model defined benefits separately under fund entitlements and terms. |
| Payments and balances | Debit account-based pension withdrawals from the fund and credit the nominated bank. Keep tax components, withholding, statutory minimums, payment frequency and depletion date. |

Closing fund balance = opening balance + external and internal inflows + investment returns − fund tax, fees and insurance − withdrawals and transfers out. Show personal tax, fund contributions tax and regulatory limits separately. Aggregate concessional contributions across funds by client and financial year. Check excess amounts, additional tax, carry-forward limits and eligibility separately.

Check personal deduction conditions, including a valid notice of intent and fund acknowledgement, against the relevant year's rules. Example rates apply only to the stated scenarios. [ATO personal contributions](https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/deductions-you-can-claim/investments-insurance-and-super/personal-super-contributions) and [salary sacrifice](https://www.ato.gov.au/individuals/super/growing-your-super/adding-to-your-super/Salary-sacrificing-super/)

**Acceptance check.** Start at 100,000 and withdraw 500 monthly with no returns, tax, fees or other flows. After 12 months the fund holds 94,000 and bank cash has increased by 6,000. Combined value remains 100,000.

## 7. Income, expenses and cash routing

Split records by income source or spending purpose. Actual keeps the amount for the period and its evidence. Plan adds future start and end dates, frequency, variability and inflation assumptions.

| Source or expense | Key inputs and destination |
| --- | --- |
| Employment and self-employment | By employer, record gross pay, salary sacrifice, withholding, other deductions, net bank receipts and additional employer Super. Separate turnover, operating expenses, drawings and tax instalments for self-employment. |
| Asset income | Link rent to property, interest to accounts and dividends and distributions to holdings and receiving accounts. Record ownership, gross or net basis, direct charges, withholding and credits. |
| Pensions and benefits | Connect withdrawals to the fund and receiving bank. Record Government payments, defined benefits and other income separately with taxable, exempt or unverified status. |
| Expenses and transfers | Record account, date and amount for living costs, property operations, loan interest, investment fees, tax, insurance and one-off costs. Identify card purchases, repayments, asset trades and internal household transfers. |
| Frequency and variation | Allow weekly, fortnightly, monthly, quarterly, half-yearly, yearly, one-off or custom dates. Keep observation period, estimation basis and confirmation for variable earnings. Wages may end at retirement. |

### Cash and tax use different amounts

Keep Gross amount, Tax withheld, Net received and Amount basis. Net receipts alone support cash flow. Flag missing tax inputs. Avoid deducting withholding and salary sacrifice twice from net deposits. Additional employer contributions go directly to the fund.

Closing bank cash = opening cash + settled external receipts + internal transfers in − external payments − internal transfers out. Show monthly actual and projected calendars alongside normalised averages. Budget zero for confirmed absence of income. Show Pending for unconfirmed income.

**Acceptance check.** Net fortnightly pay of 2,400 across 26 periods averages 5,200 a month. Recognise a 100 card purchase once at purchase. Bank repayment then reduces both cash and debt by 100.

## 8. Retirement goals and sustainable income

Align account cash flows on a single timeline to show living costs, withdrawal order, shortfalls and pension balances together.

| Information | Comparison and calculation |
| --- | --- |
| Client goals | Date of birth, retirement date or age, horizon, current household role, housing, one-off retirement costs, annual spending in today's money, flexible spending and minimum cash reserve. |
| Valuation basis | Show nominal amounts in that year's prices. Today's value = nominal amount ÷ cumulative inflation factor. Apply category assumptions and align price bases and target dates before comparison. |
| Funding order | Calculate after-tax wages, rental and investment income, confirmed benefits and other income each period. Cover remaining annual costs from nominated banks, investments or accessible Super in sequence. Check minimum withdrawals and balances each period. |
| Payment checks | Capture Age Pension eligibility status, residence, household and housing circumstances, assessable income and assets, and assessment date. Allow manual entry of existing payment sources and amounts. Leave uncertain entitlements pending. |
| Outputs and sensitivity | Show retirement balances by account, annual after-tax resources, target spending, annual gaps, earliest shortfall date and closing capital. Test retirement age, inflation, return sequence, longevity and spending independently. |

Government payments depend on age, residence and applicable tests. Assessment may require partner details and deemed income from financial assets even for an individual file. Where evidence is missing, use only verified benefits or explicit manual scenarios. [Services Australia eligibility](https://www.servicesaustralia.gov.au/who-can-get-age-pension?context=22526) and [income test and deeming](https://www.servicesaustralia.gov.au/income-test-for-age-pension?context=22526)

**Acceptance check.** At 2% annual inflation, living costs of 40,000 in today's money become 41,616 after two years. With external after-tax income of 35,000 on that basis, withdraw 6,616 and reduce the source account accordingly. [Account-based pensions](https://moneysmart.gov.au/retirement-income-sources/account-based-pensions)

To solve for required capital, fix the target date, withdrawal order, after-tax return path and desired closing balance. Find the lowest opening capital that covers every payment. For equal year-end net spending D, constant real net return r, n periods and no closing reserve, capital = D × [1 − (1+r)⁻ⁿ] ÷ r. At zero real return, capital = D × n. Spending 10,000 annually for 3 years requires 30,000.

### Reading the current retirement comparison

The report starts at the file's planning start date and records flows and balances at each retirement year-end. Super depletion is the first date the combined balance of participating Super accounts reaches zero. The first living-cost shortfall is the first year-end when the ordered sources cannot cover the budget. Calculate the dates independently.

Each year, government benefits used + other external income used + Super withdrawals spent + actual payments from other accounts and retained cash + unfunded amount = target spending. Keep excess compulsory withdrawals in cash and count them as funding when spent. Convert budget, sources and gaps together for the selected year and price basis.

See the [acceptance record](acceptance.md) for worked examples, benefit assumptions and cross-date limitations. The [retirement model](../backend/planning/retirement.py) defines funding order and inflation factors.

## 9. Australian personal tax by financial year

Maintain one personal tax summary per client per financial year and separate tax for each fund. Actual may refer to an ATO notice of assessment. Plan produces an Estimate with the year and conditions of application.

| Layer | Inputs and rules |
| --- | --- |
| Applicability | Use 1 July to 30 June of the following year. Record residency, changes during the year, rate version, Medicare treatment and credit eligibility. Flag incomplete rule coverage for review. |
| Taxable income | Sum assessable income, relevant net capital gains and applicable dividend gross-ups, then subtract confirmed deductions. Distinguish private expenses, immediate deductions and cost base additions. |
| Liability and payments | Apply effective progressive rates, levies and offsets. Separate refundable and non-refundable credits. Itemise PAYG withholding, PAYG instalments, refunds and amounts due. |
| Timing and evidence | Keep assessment year, settlement date, withholding date, fund receipt date and filing evidence. Assign the year by event rules. Separate assessments, estimates, amounts paid and payment dates. |
| Comparison measures | Taxable income, Personal tax liability, Tax already paid, Balance payable/refund, Super contributions tax and After-tax cash. Deduct fund tax from the fund once. |

**Acceptance check.** Assume the entire increment attracts 30% personal marginal tax and 15% contributions tax, with enough concessional cap space. Ignore Medicare and other adjustments. Sacrificing 1,000 of salary reduces taxable income by 1,000, personal tax by 300 and disposable cash by 700. The fund pays 150 in contributions tax and receives 850 net. Combined tax falls by 150.

Record deduction status separately for ordinary after-tax contributions. Apply the deduction after recording the amount claimed and fund acknowledgement. Compare full-year liabilities to measure savings and calculate each bracket separately when crossing thresholds. [ATO resident rates](https://www.ato.gov.au/tax-rates-and-codes/tax-rates-australian-residents) and [concessional contributions cap](https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/growing-and-keeping-track-of-your-super/caps-limits-and-tax-on-super-contributions/concessional-contributions-cap)

For a typical rental sale contracted on 25 June and settled on 15 July, the CGT event usually falls in the contract year. Settlement cash arrives in the next financial year. Record both dates and relevant exceptions. Use tax statements to attribute annual fund distributions and keep actual payment dates for cash flows.

## 10. Desktop comparison, exceptions and acceptance

Cases organise meetings and financial files. Unassigned holds unclassified material. Financial files within a case show snapshots, Plans and variations by actual source. Balances over time shows history and projections with recorded balances. A dashed line shows the selected Plan's own projection.

| Action or boundary | Expected result |
| --- | --- |
| Open and copy | Actual and Plan share category order, amount bases and editors. Start blank or copy an existing file. Changes affect only the copy. Keep version, time and results in the selected Plan snapshot. |
| Compare and trace | Select files at the top, swap sides or copy into a new file. Difference = right − left. Open a category to trace each asset, flow, evidence and contribution to the difference. Match independently created namesakes explicitly. |
| Save and concurrency | Confirm each side separately. After Edit existing file, preserve that draft and block actions that would replace it until saved or discarded. Retain inputs on conflict for reconciliation. Commit a retry once. |
| Missing data and coverage | Distinguish true zero, confirmed absence, uncollected data, missing valuation, pending tax treatment and unmatched records. Show known subtotals and list gaps. Leave missing rates and taxes unset. |
| Time consistency | Connect only valid Actual dates with solid lines. Project from the source Plan's opening position and keep distinct starting values on the same day. Trace balance dates, reporting periods and financial years. |
| Extra payment cap | With principal of 1,000 and planned monthly extras of 500, ignore other principal and interest. Actual extra principal over a year totals 1,000. Keep the remaining 5,000 at source or reallocate explicitly. |
| Investment terminology | A 10,000 holding at 10% net annual return with no new investment ends at 11,000. The closing value of new money is zero. Identically named measures must agree across trends and comparison. |

### Delivery checks

Net worth trend should show Net worth, Cash, Term deposits, Property, Investments, Super and Debts. Label the debt sign, mark the boundary between historical and projected dates, provide a legend and leave gaps for missing data. Give each asset or liability category its own page with fields expanded. After an edit show that side's result and the right-minus-left difference.

Run Actual against Actual, Actual against Plan and Plan against Plan using the same examples. Trace totals to records, check that swapping reverses signs and keep accounts with identical names distinct. Check labels for pre-tax and after-tax amounts, nominal and today's prices, balances and period flows. Record each module as passed, awaiting data or awaiting implementation.
