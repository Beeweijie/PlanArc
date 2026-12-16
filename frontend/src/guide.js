import { watchSignOut } from "./shared/session";

const get = id => document.getElementById(id);

if (import.meta.env.VITE_DEMO_RELEASE) {
  watchSignOut();
  document.querySelectorAll("[data-release]").forEach(label => {
    label.textContent = import.meta.env.VITE_DEMO_TAG;
  });
  get("preview-reset").textContent = "All visitors share these records. Each new release starts with fresh examples.";
}

const chapters = [...document.querySelectorAll("#contents a")].map(link => ({
  link, section: get(link.hash.slice(1)),
}));
let current;
function trackReading() {
  const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
  const match = atEnd ? chapters.at(-1) : chapters.findLast(({section}) =>
    section.getBoundingClientRect().top < 130) || chapters[0];
  if (current === match.link) return;
  current?.removeAttribute("aria-current");
  current = match.link;
  current.setAttribute("aria-current", "location");
  const pane = get("contents");
  const box = current.getBoundingClientRect();
  if (box.bottom > pane.getBoundingClientRect().bottom || box.top < pane.getBoundingClientRect().top) {
    pane.scrollTop += box.top - pane.getBoundingClientRect().top - pane.clientHeight / 2;
  }
}
window.addEventListener("scroll", trackReading, {passive: true});
window.addEventListener("resize", trackReading);
window.addEventListener("load", trackReading);
trackReading();

const search = get("search");
const results = get("results");
const matches = get("matches");
const simplify = value => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const index = chapters.flatMap(({section}) => {
  const heading = section.querySelector("h2").textContent;
  const tasks = [...section.querySelectorAll(".task")];
  return (tasks.length ? tasks : [section]).map(item => {
    const title = item.querySelector("h3")?.textContent || heading;
    const fields = [...item.querySelectorAll("b,th")].map(el => el.textContent).join(" ");
    return {heading, title, id: item.id, name: simplify(title), fields: simplify(fields),
      body: simplify(heading + " " + item.textContent)};
  });
});
function findTasks() {
  const query = simplify(search.value);
  matches.replaceChildren();
  results.hidden = !query;
  if (!query) return;
  const words = query.split(" ");
  const found = index.filter(item => words.every(word => item.body.includes(word)));
  const score = item => Number(item.name.includes(query)) * 10 + Number(item.fields.includes(query)) * 5 +
    words.filter(word => item.name.includes(word)).length;
  found.sort((a,b) => score(b) - score(a));
  get("count").textContent = found.length ? found.length + (found.length === 1 ? " match" : " matches") :
    "No matching task. Try “cash”, “goal” or “decision”.";
  for (const item of found) {
    const link = document.createElement("a");
    link.href = "#" + item.id;
    if (item.title !== item.heading) {
      const chapter = document.createElement("small");
      chapter.textContent = item.heading;
      link.append(chapter);
    }
    link.append(item.title);
    matches.append(link);
  }
}
search.addEventListener("input", findTasks);
search.addEventListener("focus", findTasks);
document.addEventListener("click", event => {
  if (!event.target.closest(".search") || event.target.closest("#matches a")) results.hidden = true;
  if (event.target === search && results.hidden) findTasks();
});
document.querySelector(".search").addEventListener("focusout", event => {
  if (!event.currentTarget.contains(event.relatedTarget)) results.hidden = true;
});
document.addEventListener("keydown", event => {
  if (event.key === "/" && event.target !== search && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault();
    search.focus();
    search.select();
  } else if (event.key === "Escape" && !results.hidden) {
    event.preventDefault();
    search.focus();
    results.hidden = true;
  } else if (event.target === search && !results.hidden && matches.firstElementChild) {
    if (event.key === "Enter") matches.firstElementChild.click();
    if (event.key === "ArrowDown") {
      event.preventDefault();
      matches.firstElementChild.focus();
    }
  }
});
matches.addEventListener("click", event => {
  const link = event.target.closest("a");
  if (!link) return;
  search.value = "";
  const task = get(link.hash.slice(1));
  task.tabIndex = -1;
  task.focus({preventScroll:true});
});

get("print").addEventListener("click", () => window.print());
