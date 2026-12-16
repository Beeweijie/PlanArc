export const subtypes = {
  Cash: [
    "Transaction account",
    "Savings account",
    "Mortgage offset",
    "Term deposit",
    "Cash on hand",
    "Brokerage cash",
  ],
  Property: ["Owner occupied", "Investment property", "Mixed use", "Land"],
  Investments: [
    "Shares",
    "Exchange-traded fund",
    "Managed fund",
    "Bonds",
    "Investment account",
  ],
  Super: ["Accumulation", "Account-based pension", "Defined benefit"],
  "Other asset": [
    "Vehicle",
    "Valuables",
    "Private business",
    "Trust interest",
    "Other asset",
  ],
  Loan: [
    "Principal and interest",
    "Interest only",
    "Personal loan",
    "Credit card",
    "Overdraft",
  ],
  Income: [
    "Employment",
    "Self-employment",
    "Rent",
    "Interest",
    "Dividends",
    "Fund distribution",
    "Super pension",
    "Government payments",
    "Defined benefit",
    "Other income",
  ],
  Expense: [
    "Living costs",
    "Property expenses",
    "Loan repayments",
    "Loan interest",
    "Investment fees",
    "Insurance",
    "Tax payment",
    "Credit card purchase",
    "Credit card repayment",
    "One-off expense",
    "Other expenses",
  ],
};

export const regularFrequencies = [
  "Weekly",
  "Fortnightly",
  "Monthly",
  "Quarterly",
  "Half-yearly",
  "Annually",
];

// Default shortcuts for an individual client's financial file. The full
// subtype catalogue above remains the source for loading and editing records.
export const commonRecordTypes = {
  Cash: ["Transaction account", "Savings account", "Mortgage offset", "Term deposit"],
  Property: ["Owner occupied", "Investment property"],
  Investments: ["Investment account", "Shares", "Exchange-traded fund", "Managed fund"],
  Super: ["Accumulation", "Account-based pension"],
  "Other asset": ["Vehicle"],
  Loan: ["Principal and interest", "Interest only", "Personal loan", "Credit card"],
  Income: ["Employment", "Rent", "Interest", "Dividends", "Super pension", "Government payments"],
  Expense: ["Living costs", "Property expenses", "Loan repayments", "Insurance", "One-off expense"],
};

export function isCommonRecordType(kind, type) {
  return commonRecordTypes[kind]?.includes(type) || false;
}
export const frequencies = [...regularFrequencies, "Once", "Custom"];

const text = (key, label, props = {}) => ({
  key,
  label,
  type: "text",
  ...props,
});
const note = (key, label) => ({ key, label, type: "textarea", span: true });
const date = (key, label) => ({ key, label, type: "date" });
const number = (key, label, props = {}) => ({
  key,
  label,
  type: "number",
  min: 0,
  step: "any",
  ...props,
});
const percent = (key, label) => number(key, label + " (%)", { max: 100 });
const growth = (key, label) =>
  number(key, label + " (%)", { min: -100, max: 1000 });
const select = (key, label, options, props = {}) => ({
  key,
  label,
  type: "select",
  options,
  ...props,
});
const confirm = (key, label) => ({ key, label, type: "confirmation" });
const link = (key, label, accepts) => ({ key, label, type: "link", accepts });
const list = (key, label, singular, columns) => ({
  key,
  label,
  type: "list",
  singular,
  columns,
});
const section = (title, fields) => ({ title, fields: fields.filter(Boolean) });
const isBank = (rec) => rec.kind === "Cash" && rec.subtype !== "Term deposit";
const bank = (label) => link("payment_account_id", label, isBank);
const fund = (label) =>
  link("super_account_id", label, (rec) => rec.kind === "Super");
const assetLink = (label, kinds) =>
  link("linked_asset_id", label, (rec) => kinds.includes(rec.kind));
const cards = (rec) =>
  rec.kind === "Loan" && ["Credit card", "Overdraft"].includes(rec.subtype);
const customDates = {
  key: "custom_dates",
  label: "Payment dates",
  type: "dates",
  singular: "date",
};
const start = date("start_date", "Start date");
const end = date("end_date", "End date");
const firstPayment = date("first_payment_date", "First payment date");
const cashRate = percent("record.rate", "Annual interest rate");

export const isAsset = record =>
  ["Cash", "Property", "Other asset", "Investments", "Super"].includes(record.kind);
export const isInvestmentAccount = (r) =>
  r.kind === "Investments" && r.subtype === "Investment account";
export const isOrdinaryBank = (r) =>
  r.kind === "Cash" &&
  ["Transaction account", "Savings account"].includes(r.subtype);

// Reuse the actual controls, including validation, currencies and link
// filters. Each field has one editable location regardless of the layout.
function moveFileFields(sections, target, keys) {
  const moved = new Map();
  for (const group of sections) {
    group.fields = group.fields.filter(field => {
      if (!keys.includes(field.key)) return true;
      moved.set(field.key, field);
      return false;
    });
  }
  for (const key of keys) {
    if (moved.has(key)) target.fields.push(moved.get(key));
  }
}

function organiseFileFields(sections, record) {
  const { kind, subtype } = record;
  const main = sections[0];
  // Group the type selector as well as the shortcuts. Existing saved values
  // outside either list are handled by the editor's legacy option.
  const typeSelector = main.fields.find(field => field.key === "record.subtype");
  if (typeSelector) typeSelector.otherOptions = typeSelector.options.filter(type => !isCommonRecordType(kind, type));
  if (!isCommonRecordType(kind, subtype)) return sections;

  let keys = [];
  switch (kind) {
    case "Cash":
      if (subtype === "Term deposit") keys = ["record.rate", "record.maturity", "interest_frequency"];
      else if (subtype === "Mortgage offset") keys = ["record.related", "offset_pct", "available_balance"];
      else keys = ["available_balance", ...(isOrdinaryBank(record) ? ["record.reserved"] : []),
        "record.rate", "interest_frequency"];
      break;
    case "Property":
      keys = ["address", "ownership_basis", "ownership_pct", "growth_rate"];
      break;
    case "Other asset":
      keys = ["acquired_date", "growth_rate"];
      break;
    case "Investments":
      if (!isInvestmentAccount(record)) keys = ["symbol", "record.units", "record.price", "cost_base"];
      break;
    case "Super": {
      keys = ["fund_name", "investment_option", "annual_fee"];
      const pension = subtype === "Account-based pension";
      const payments = section(pension ? "Pension payments" : "Super contributions", []);
      const paymentKeys = pension
        ? ["drawdown_amount", "drawdown_frequency", "first_payment_date", "custom_dates", "minimum_drawdown", "tax_withheld", "payment_account_id"]
        : ["employer_contribution", "personal_contribution", "payment_frequency", "contribution_received_date",
           "personal_contribution_deduction", "deduction_acknowledged", "fund_tax_rate"];
      moveFileFields(sections, payments, paymentKeys);
      sections.splice(1, 0, payments);
      break;
    }
    case "Loan":
      keys = ["record.rate", "rate_type", subtype === "Credit card" ? "credit_limit" : "record.years",
        "payment_amount", "payment_frequency"];
      break;
    case "Income":
      if (subtype === "Employment") {
        const payslip = section("Pay & super", []);
        moveFileFields(sections, payslip, ["gross_amount", "tax_withheld", "other_deductions", "salary_sacrifice",
          "net_amount", "employer_super_applies", "employer_super", "super_account_id"]);
        sections.splice(1, 0, payslip);
      }
      keys = ["payment_account_id"];
      break;
    case "Expense":
      keys = ["payment_account_id", "linked_asset_id"];
      break;
  }
  moveFileFields(sections, main, keys);
  return sections.filter(group => group.fields.length > 0);
}

export function recordSections(record, fileKind, fileEditor = false) {
  const { kind, subtype, details = {} } = record;
  const currency = details.currency || "AUD";
  const money = (key, label, props) =>
    number(key, label + " (" + currency + ")", props);
  const isFlow = kind === "Income" || kind === "Expense";
  const isLoan = kind === "Loan";
  const term = subtype === "Term deposit";
  const offset = subtype === "Mortgage offset";
  const isCard = subtype === "Credit card" || subtype === "Overdraft";
  const salary = subtype === "Employment";
  const bond = subtype === "Bonds";
  const investmentAccount = isInvestmentAccount(record);
  const bankForm = fileEditor && isOrdinaryBank(record);
  const sections = [
    section("Record details", [
      text("record.name", "Record name", {
        span: true,
        required: true,
        maxLength: 120,
      }),
      select("record.kind", "Category", Object.keys(subtypes), {
        required: true,
      }),
      select("record.subtype", "Type", subtypes[kind], { required: true }),
      money(
        "record.amount",
        isLoan
          ? "Outstanding principal"
          : kind === "Property"
            ? "Market value"
            : kind === "Super"
              ? "Statement balance"
              : isFlow
                ? "Amount per payment"
                : "Amount",
        kind === "Investments" &&
          record.units != null &&
          record.units !== "" &&
          record.price != null &&
          record.price !== ""
          ? {
              readOnly: true,
              hint: "Calculated from the units and market price on save.",
            }
          : {},
      ),
      {
        ...date("record.as_of", isFlow ? "As at" : "Valuation date"),
        required: true,
      },
      isFlow && select("amount_basis", "Amount basis", ["Gross", "Net"]),
      isFlow &&
        select("record.frequency", "Frequency", frequencies, {
          required: true,
        }),
      salary && confirm("employer_super_applies", "Does the employer contribute super for this pay?"),
      salary && details.employer_super_applies === true &&
        money("employer_super", "Employer super per pay"),
      salary && money("salary_sacrifice", "Salary sacrificed to super per pay"),
      salary && fund("Receiving super fund"),
    ]),
  ];

  sections.push(
    section("Ownership & currency", [
      text(
        "holder",
        isLoan ? "Borrower or joint borrowers" : "Account holder or owner",
      ),
      select("ownership_type", "Ownership", ["Sole", "Joint", "Other"]),
      select(
        "ownership_basis",
        "Entered amount represents",
        ["Whole asset", "Personal amount"],
        {
          optionLabels: {
            "Whole asset": isLoan
              ? "Entire liability"
              : isFlow
                ? "Entire payment"
                : "Entire asset",
            "Personal amount": "Client’s portion",
          },
        },
      ),
      percent("ownership_pct", "Client’s share"),
      isLoan &&
        note("joint_liability", "Joint liability and allocation evidence"),
      text("currency", "Original currency", {
        maxLength: 3,
        pattern: "[A-Z]{3}",
        placeholder: "AUD",
      }),
      currency !== "AUD" &&
        number("fx_rate", "AUD per unit of original currency", {
          min: 0.000000001,
        }),
      currency !== "AUD" && date("fx_date", "Exchange rate date"),
    ]),
  );

  if (kind === "Cash" && subtype === "Cash on hand") {
    sections.push(
      section("Cash details", [money("record.reserved", "Set aside")]),
    );
  } else if (kind === "Cash") {
    sections.push(
      section(
        term ? "Deposit terms" : offset ? "Offset terms" : "Account terms",
        [
          fileEditor && (term || offset) && text("product_reference", "Bank"),
          !term && money("available_balance", "Available balance", bankForm ? {
            hint: details.available_balance != null && details.available_balance !== "" &&
              Number(details.available_balance) !== Number(record.amount)
              ? "This amount differs from the balance. Clear it to use the account balance."
              : "Leave blank to use the account balance.",
          } : {}),
          !term && money("record.reserved", "Set aside", bankForm ? {
            hint: "Enter 0 if none. A blank reserve leaves available cash pending.",
          } : {}),
          cashRate,
          select("rate_basis", "Interest rate basis", ["Nominal", "Effective"]),
          select("interest_basis", "Interest calculation", [
            "Daily",
            "Periodic",
          ]),
          select("day_count", "Day-count denominator", [365, 360, 366]),
          select("interest_frequency", "Interest payment frequency", [
            ...regularFrequencies,
            ...(term ? ["At maturity"] : []),
          ]),
          money("accrued_interest", "Accrued unpaid interest"),
          money("annual_fee", "Annual fees"),
          note("rate_conditions", "Rate tiers and eligibility conditions"),
          offset &&
            link("record.related", "Linked loan", (rec) => rec.kind === "Loan"),
          offset && percent("offset_pct", "Eligible offset percentage"),
          offset && date("offset_start_date", "Offset effective date"),
          term && date("start_date", "Deposit start date"),
          term && date("record.maturity", "Maturity date"),
          bank(term ? "Settlement account" : "Interest receiving account"),
          term &&
            select("maturity_action", "Maturity instruction", [
              "Pay to bank",
              "Renew principal",
              "Renew principal and interest",
            ]),
          term && percent("renewal_rate", "Renewal interest rate"),
          term &&
            number("renewal_months", "Renewal term (months)", {
              min: 1,
              max: 600,
              step: 1,
            }),
          term && note("early_withdrawal_terms", "Early withdrawal terms"),
        ],
      ),
    );
  }
  if (isLoan) {
    sections.push(
      section(isCard ? "Credit & repayments" : "Loan & repayments", [
        cashRate,
        select("rate_type", "Rate type", ["Fixed", "Variable"]),
        select("interest_basis", "Interest calculation", ["Daily", "Periodic"]),
        select("day_count", "Day-count denominator", [365, 360, 366]),
        number("record.years", "Remaining term (years)", {
          min: 1,
          max: 60,
          step: 1,
        }),
        money(
          "payment_amount",
          isCard ? "Statement repayment" : "Contractual repayment",
        ),
        select("payment_frequency", "Repayment frequency", frequencies),
        date(
          "first_payment_date",
          isCard ? "Statement due date" : "First repayment date",
        ),
        details.payment_frequency === "Custom" && customDates,
        bank("Repayment account"),
        assetLink("Secured asset", ["Property", "Investments", "Other asset"]),
        money("fee_per_payment", "Fee per repayment"),
        money("accrued_interest", "Accrued unpaid interest"),
        money("unpaid_fees", "Unpaid fees"),
        money("credit_limit", "Credit limit"),
        money("redraw_available", "Available redraw"),
        money("annual_fee", "Annual fees"),
        date("rate_change_date", "Repricing date"),
        percent("revised_rate", "Revised annual rate"),
        subtype === "Interest only" &&
          date("interest_only_end", "Interest-only period ends"),
        subtype === "Interest only" &&
          percent("post_io_rate", "Rate after interest-only period"),
        isCard && note("interest_free_terms", "Interest-free terms"),
      ]),
    );
    sections.push(
      section("Loan purpose", [
        list("loan_uses", "Loan uses", "loan use", [
          text("purpose", "Purpose"),
          money("amount", "Amount allocated"),
          percent("private_pct", "Private use"),
          text("evidence", "Supporting evidence"),
        ]),
      ]),
    );
  }
  if (kind === "Property") {
    sections.push(
      section("Property & rent", [
        text("address", "Address or property description", { span: true }),
        date("acquired_date", "Acquisition date"),
        growth("growth_rate", "Annual property growth"),
        money("rent_amount", "Gross rent per payment"),
        select("rent_frequency", "Rent frequency", frequencies),
        money("operating_cost_amount", "Operating costs per rent payment"),
        bank("Settlement account"),
        start,
        end,
        date("first_payment_date", "First rent payment"),
        details.rent_frequency === "Custom" && customDates,
        list("property_periods", "Property use periods", "period", [
          select("use", "Property use", [
            "Owner occupied",
            "Rented",
            "Vacant",
            "Private use",
          ]),
          date("start", "From"),
          date("end", "Until"),
        ]),
      ]),
    );
  }
  if (kind === "Other asset") {
    sections.push(
      section("Valuation", [
        date("acquired_date", "Acquisition date"),
        growth("growth_rate", "Annual change in value"),
        money("residual_value", "Residual value"),
        bank("Settlement account"),
        note("liquidity_terms", "Liquidity and valuation terms"),
      ]),
    );
  }
  if (
    kind === "Property" ||
    kind === "Other asset" ||
    (kind === "Investments" && !investmentAccount)
  ) {
    sections.push(
      section("Cost base & sale", [
        money("cost_base", "Cost base"),
        date("contract_date", "Sale contract date"),
        money("sale_price", "Gross sale price"),
        date("sale_date", "Sale settlement date"),
        money("selling_costs", "Selling costs"),
        kind === "Property" &&
          money("capital_improvements", "Capital improvements"),
        kind === "Property" &&
          money("capital_works_adjustments", "Capital works adjustments"),
      ]),
    );
  }
  if (kind === "Investments" && !investmentAccount) {
    sections.splice(
      2,
      0,
      section(bond ? "Bond holding" : "Investment holding", [
        text("symbol", "Security code"),
        text("holding_account", "Account reference on statement"),
        number("record.units", bond ? "Bonds held" : "Units held"),
        money("record.price", bond ? "Market price per bond" : "Unit price"),
        select("return_basis", "Return assumption", [
          "Price growth plus distributions",
          "Total return",
        ]),
        growth("growth_rate", "Annual growth or total return"),
        bank("Settlement account"),
        bond && select("price_basis", "Quoted price basis", ["Clean", "Dirty"]),
        bond && money("accrued_interest", "Accrued interest for holding"),
        bond && money("face_value", "Face value per bond"),
        bond && percent("coupon_rate", "Annual coupon rate"),
        bond && select("payment_frequency", "Coupon frequency", frequencies),
        bond && date("first_payment_date", "First coupon date"),
        bond && details.payment_frequency === "Custom" && customDates,
        bond && date("record.maturity", "Maturity date"),
      ]),
    );
    sections.push(
      section("Distributions & parcels", [
        money("distribution_amount", "Cash distribution for holding"),
        date("distribution_date", "Distribution date"),
        select("distribution_mode", "Distribution instruction", [
          "Cash",
          "Reinvest",
        ]),
        money("franking_credit", "Franking credit"),
        list("cost_lots", "Acquisition parcels", "parcel", [
          date("acquired", "Acquisition date"),
          number("units", "Units acquired"),
          money("cost", "Total acquisition cost"),
          money("fees", "Acquisition fees"),
          text("evidence", "Contract note or reference"),
        ]),
      ]),
    );
  }
  if (kind === "Super") {
    sections.push(
      section("Fund account", [
        text("fund_name", "Fund name"),
        text("investment_option", "Investment option"),
        growth("growth_rate", "Annual fund return"),
        select("return_tax_basis", "Fund return basis", ["Gross", "Net"]),
        percent("fund_earnings_tax_rate", "Fund earnings tax rate"),
        confirm("fees_in_return", "Annual fees included in fund return"),
        money("annual_fee", "Annual fees"),
        money("annual_insurance", "Annual insurance premiums"),
        note(
          "covered_fees",
          "Tax and fees already reflected in balance or return",
        ),
        date("pension_access_date", "Date funds become accessible"),
        note("release_evidence", "Condition of release or benefit terms"),
      ]),
      section("Contributions & pension", [
        money("employer_contribution", "Employer contribution"),
        money("personal_contribution", "Personal contribution"),
        money("personal_contribution_deduction", "Personal deduction claimed"),
        confirm("deduction_acknowledged", "Fund acknowledged notice of intent"),
        date("contribution_received_date", "Fund receipt date"),
        percent("fund_tax_rate", "Contribution tax rate"),
        money("pension_transfer_amount", "Transfer to retirement phase"),
        date("pension_start_date", "Retirement phase transfer date"),
        link(
          "retirement_account_id",
          "Receiving pension account",
          (r) => r.kind === "Super" && r.subtype === "Account-based pension",
        ),
        money("transfer_balance_cap", "Applicable transfer balance cap"),
        money(
          "available_transfer_room",
          "Verified remaining personal cap space",
        ),
        select("payment_frequency", "Contribution frequency", frequencies),
        money("minimum_drawdown", "Annual minimum pension"),
        money("drawdown_amount", "Pension payment before withholding"),
        select("drawdown_frequency", "Pension frequency", frequencies),
        date("first_payment_date", "First pension payment date"),
        details.drawdown_frequency === "Custom" && customDates,
        bank("Linked bank account"),
      ]),
    );
  }
  if (isFlow) {
    const interest = subtype === "Interest" || subtype === "Loan interest";
    if (interest) {
      sections[0].fields.push({
        ...assetLink(
          subtype === "Interest" ? "Interest-bearing account" : "Related loan",
          subtype === "Interest" ? ["Cash", "Investments"] : ["Loan"],
        ),
        hint:
          fileKind === "Plan"
            ? "Match the source and payment date to reconcile interest with the forecast."
            : undefined,
      });
    }
    if (record.frequency === "Once") {
      sections[0].fields.push({
        ...firstPayment,
        label: "Payment date",
        hint:
          fileKind === "Actual"
            ? "Enter the settlement date to include this payment in recorded cash flow."
            : undefined,
      });
    } else if (fileKind === "Actual") {
      sections[0].fields.push({
        ...customDates,
        key: "settled_dates",
        label:
          kind === "Income"
            ? "Confirmed receipt dates"
            : "Confirmed payment dates",
      });
    }
    sections.push(
      section(kind === "Income" ? "Receipts & routing" : "Payments & routing", [
        bank(kind === "Income" ? "Receiving account" : "Paying account"),
        (subtype === "Credit card purchase" ||
          subtype === "Credit card repayment") &&
          link("credit_card_id", "Credit account", cards),
        [
          "Rent",
          "Interest",
          "Dividends",
          "Fund distribution",
          "Property expenses",
          "Investment fees",
          "Loan interest",
          "Loan repayments",
        ].includes(subtype) &&
          !interest &&
          assetLink(
            "Related account or asset",
            subtype === "Rent" || subtype === "Property expenses"
              ? ["Property"]
              : subtype.startsWith("Loan")
                ? ["Loan"]
                : subtype === "Interest"
                  ? ["Cash", "Investments"]
                  : ["Investments"],
          ),
        start,
        end,
        record.frequency !== "Once" && firstPayment,
        record.frequency === "Custom" && customDates,
        growth(
          "growth_rate",
          kind === "Income"
            ? "Annual income growth"
            : "Annual expense inflation",
        ),
        kind === "Income" &&
          money(
            "gross_amount",
            salary ? "Gross salary before deductions" : "Gross income",
            salary ? { hint: "Enter wages excluding employer super. Split an inclusive package into wages and employer super." } : undefined,
          ),
        kind === "Income" && money("net_amount", "Net received"),
        kind === "Income" && money("tax_withheld", "Tax withheld (PAYG)"),
        kind === "Income" &&
          money("other_deductions", "Other deductions per payment"),
        subtype === "Super pension" && fund("Source super fund"),
        subtype === "Self-employment" &&
          money("business_expenses", "Business expenses"),
        subtype === "Self-employment" &&
          money("personal_drawings", "Personal drawings"),
        subtype === "Self-employment" &&
          money("payg_instalment", "PAYG instalment"),
        ["Dividends", "Fund distribution"].includes(subtype) &&
          money("franking_credit", "Franking credit"),
      ]),
    );
  }
  if (
    !investmentAccount &&
    ["Income", "Expense", "Property", "Investments", "Super", "Loan"].includes(
      kind,
    )
  ) {
    sections.push(
      section("Tax details", [
        select("tax_treatment", "Tax treatment", [
          "Taxable",
          "Exempt",
          "Pending",
        ]),
        date("tax_date", "Tax attribution date"),
        ["Super", "Income", "Investments"].includes(kind) &&
          money("taxable_component", "Taxable component excluding franking"),
        kind === "Super" && money("tax_withheld", "Tax withheld from pension"),
        ["Expense", "Property", "Loan"].includes(kind) &&
          money("deductible_amount", "Deductible amount"),
        ["Expense", "Property", "Loan"].includes(kind) &&
          confirm("deduction_confirmed", "Deduction confirmed"),
        note("tax_reference", "Tax statement, calculation or review notes"),
      ]),
    );
  }
  sections.push(
    section("Evidence & notes", [
      bankForm && note("tax_reference", "Interest tax statement reference"),
      select("evidence_status", "Evidence status", [
        "Statement",
        "Estimate",
        "Assumption",
        "Pending",
      ]),
      date("verified_on", "Verified on"),
      text("record.source", "Source"),
      text("evidence_reference", "Evidence reference"),
      note(
        "assumption_source",
        fileKind === "Actual"
          ? "Estimate or contract basis"
          : "Assumption source",
      ),
      note("record.notes", "Notes"),
    ]),
  );
  if (bankForm || investmentAccount) {
    const [primary, ownership] = sections;
    const name = { ...primary.fields[0], label: "Account name" };
    const holder = { ...ownership.fields[0], label: "Account holder" };
    ownership.fields = ownership.fields.slice(1);
    sections.splice(
      -1,
      0,
      section(
        "Classification",
        primary.fields.filter(
          (f) =>
            f.key === "record.kind" ||
            (investmentAccount && f.key === "record.subtype"),
        ),
      ),
    );
    primary.fields = bankForm
      ? [
          { ...name, span: false },
          text("product_reference", "Bank"),
          select("record.subtype", "Account type", subtypes.Cash, {
            required: true,
          }),
          holder,
          money("record.amount", "Balance", { min: -1e12 }),
          { ...date("record.as_of", "Balance date"), required: true },
        ]
      : [
          name,
          text("product_reference", "Broker or platform"),
          text("holding_account", "Account reference"),
          holder,
          select(
            "valuation_method",
            "Value account using",
            ["Statement total", "Holdings total"],
            { required: true },
          ),
          ...(details.valuation_method === "Holdings total"
            ? []
            : [money("record.amount", "Statement total")]),
          { ...date("record.as_of", "Valuation date"), required: true },
        ];
  } else if (
    (kind === "Investments" || subtype === "Brokerage cash") &&
    (fileEditor || details.investment_account_id)
  ) {
    sections[0].fields.push(
      link(
        "investment_account_id",
        "Investment account (optional)",
        isInvestmentAccount,
      ),
    );
  }
  return fileEditor ? organiseFileFields(sections, record) : sections;
}
