import { routeHash } from "./routes.js";

export const sampleClient = "retirement-outlook-demo";
export const samples = {
  travel: {
    title: "Five years of travel",
    question: "What would another $4,000 a year for travel cost Jamie?",
    context: "Jamie Parker plans to retire at 65 and spend $40,500 a year. For the first five years, Jamie wants to add either $6,000 or $10,000 a year for travel.",
    headers: ["Travel per year", "Years 1–5", "Year 6", "First gap"],
    rows: [["No extra trips", "$40,500", "$40,500", "Age 86"], ["+$6,000", "$46,500", "$40,500", "Age 84"], ["+$10,000", "$50,500", "$40,500", "Age 83"]],
    finding: "Both budgets return to $40,500 in year six. The larger allowance brings the first shortfall forward by one year. Jamie chose the smaller travel budget.",
    steps: [
      ["Meeting", "Open source 4 or 5 to check Jamie’s own words about the two travel budgets.", "meetings", "retirement-travel-review", "analysis"],
      ["Actual", "Check the starting position on 10 December 2026. Jamie has $240,000 in Super and $68,000 in investments.", "file", "current-review"],
      ["Plan", "Find the $6,000 travel goal. The annual budget rises to $46,500 for five years, then returns to $40,500.", "file", "travel-6000"],
      ["Compare", "Check Input differences, then compare first shortfalls at ages 84 and 83 with saved inflation.", "compare", "travel-6000", "five-year-travel"],
      ["Decision", "Select View saved selection. Look for the reason, both file versions and the year-six budget.", "decisions"],
    ],
  },
  car: {
    title: "Replacing the car",
    question: "How would Jamie fund a new car in year two?",
    context: "Start from the same $40,500 annual budget, without the trips. Jamie is choosing between two cars. Each purchase happens once, in the second year of retirement.",
    headers: ["Car price", "Year 2", "Year 3", "First gap"],
    rows: [["No purchase", "$40,500", "$40,500", "Age 86"], ["$18,000", "$58,500", "$40,500", "Age 85"], ["$28,000", "$68,500", "$40,500", "Age 84"]],
    finding: "The larger purchase brings the first gap forward by one year. Try a fixed Super withdrawal on the same $28,000 purchase to see which account covers the difference.",
    steps: [
      ["Meeting", "Check Jamie’s two car prices and the timing in turns 4 and 5. This case is still open.", "meetings", "car-review", "analysis"],
      ["Plan", "Find the $18,000 purchase in year two. The budget jumps to $58,500 for one year.", "file", "car-18000"],
      ["Compare", "Compare year two at $58,500 and $68,500. You can try Record decision on either car and add a fictional reason.", "compare", "car-18000", "car-28000"],
      ["Funding", "Hold the car price fixed. Compare Super withdrawals as needed with a fixed $30,000 and inspect year two.", "compare", "car-28000", "car-fixed"],
      ["Decision", "Check the open follow-up. If you recorded a decision, open View saved selection and check the year-two budget.", "decisions"],
    ],
  },
};

export function destination(story, index) {
  const [, , page, file = "", right = ""] = samples[story].steps[index];
  return [page, sampleClient, file, right, story, ""];
}

export function sampleLink(story, index) {
  return "/?tour=" + story + "#" + routeHash(...destination(story, index));
}
