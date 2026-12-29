import { dishesFrom } from "./dishes.js";
import { addressAt, AREAS, CRAVINGS, findArea, isDemo, search } from "./places.js";

const $ = (id) => document.getElementById(id);
const DIETS = ["vegetarian", "vegan", "halal", "gluten-free"];
const MAX_CRAVINGS = 3;
const DEFAULTS = { cravings: [], diets: [], openNow: false, radius: 8, rating: 4, budget: 0, count: 3, center: AREAS[2] };

/* Saved on this device only: preferences and the ids of hidden places.
   Restaurant details are never stored, as Google's terms limit that. */
function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: works for this visit only */ }
}
const PREFS = "richmond-eats.prefs", HIDDEN = "richmond-eats.hidden";
let prefs = { ...DEFAULTS, ...load(PREFS, {}) };
let hidden = new Set(load(HIDDEN, []));

let pool = [], shown = [], seen = new Set(), kept = new Set(), narrowing = [], winner = null, picking = false, run = 0;

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in n ? (n[k] = v) : n.setAttribute(k, v);
  n.append(...kids.filter((x) => x != null && x !== false));
  return n;
}
const link = (url, text) => /^https:\/\//.test(url || "") ? el("a", { href: url, target: "_blank", rel: "noopener" }, text) : text;

/* ---------- Order slip ---------- */
function tick(type, name, value, checked, ...label) {
  return el("label", {}, el("input", { type, name, value, checked }), ...label);
}
function drawSlip() {
  $("cravings").replaceChildren(...CRAVINGS.map((c) =>
    tick("checkbox", "craving", c.id, prefs.cravings.includes(c.id), c.name)));
  $("areas").replaceChildren(...AREAS.map((a) => tick("radio", "area", a.id, prefs.center.id === a.id, a.name)));
  $("needs").replaceChildren(
    tick("checkbox", "open", "open", prefs.openNow, "Open now"),
    ...DIETS.map((d) => tick("checkbox", "diet", d, prefs.diets.includes(d), d[0].toUpperCase() + d.slice(1))));
  for (const k of ["radius", "rating", "budget", "count"]) $(k).value = prefs[k];
  $("where").textContent = prefs.center.id ? "" : `Searching near ${prefs.center.name}.`;
  limitCravings();
  summarize();
}
function summarize() {
  const chosen = (id) => $(id).selectedOptions[0].text;
  $("summary").textContent = [
    `Near ${prefs.center.name}, within ${prefs.radius} km`,
    prefs.rating && `rated ${chosen("rating")}`,
    prefs.budget && chosen("budget").toLowerCase(),
    prefs.openNow && "open now",
    ...prefs.diets,
  ].filter(Boolean).join(", ");
}
function limitCravings() {
  const full = prefs.cravings.length >= MAX_CRAVINGS;
  for (const i of $("cravings").querySelectorAll("input")) i.disabled = full && !i.checked;
}
function setCenter(center) {
  prefs.center = center;
  save(PREFS, prefs);
  for (const i of $("areas").querySelectorAll("input")) i.checked = i.value === center.id;
  $("where").textContent = center.id ? "" : `Searching near ${center.name}.`;
  summarize();
}
$("slip").addEventListener("change", () => {
  const values = (name) => [...document.querySelectorAll(`input[name=${name}]:checked`)].map((i) => i.value);
  prefs.cravings = values("craving");
  prefs.diets = values("diet");
  prefs.openNow = values("open").length > 0;
  for (const k of ["radius", "rating", "budget", "count"]) prefs[k] = Number($(k).value);
  const area = AREAS.find((a) => a.id === values("area")[0]);
  if (area && area.id !== prefs.center.id) {
    setCenter(area);
    $("area-text").value = "";
  }
  limitCravings();
  summarize();
  save(PREFS, prefs);
});
$("slip").addEventListener("submit", (e) => { e.preventDefault(); find(true); });
$("reset").addEventListener("click", () => {
  prefs = { ...DEFAULTS };
  hidden = new Set();
  try { localStorage.removeItem(PREFS); localStorage.removeItem(HIDDEN); } catch { /* nothing saved */ }
  drawSlip();
  $("where").textContent = "Preferences and hidden places cleared.";
});

async function setTypedArea() {
  const text = $("area-text").value.trim();
  if (!text) return $("area-text").focus();
  $("area-go").disabled = true;
  $("where").textContent = "Looking that up…";
  try {
    setCenter({ name: text, ...await findArea(text) });
  } catch (e) {
    $("where").textContent = e.message === "demo-area"
      ? "Typing an area needs the Google key. Pick one of the four above for now."
      : e.message === "no-area" ? `No match for “${text}”. Try adding the city.` : explain(e);
  }
  $("area-go").disabled = false;
}
$("area-go").addEventListener("click", setTypedArea);
$("area-text").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); setTypedArea(); } });
$("locate").addEventListener("click", () => {
  if (!navigator.geolocation) return void ($("where").textContent = "This browser can't share a location. Pick an area instead.");
  $("where").textContent = "Finding you…";
  $("locate").disabled = true;
  navigator.geolocation.getCurrentPosition(async ({ coords }) => {
    // About 100 m precision is plenty for finding dinner, and is all that gets saved.
    const here = { name: "you", lat: +coords.latitude.toFixed(3), lng: +coords.longitude.toFixed(3) };
    setCenter(here);
    $("locate").disabled = false;
    $("area-text").value = "";
    try {
      const address = await addressAt({ lat: coords.latitude, lng: coords.longitude });
      if (prefs.center !== here) return; // Another area was chosen meanwhile.
      if (address) {
        // Shown for this visit only, never saved.
        $("area-text").value = address;
        $("where").textContent = "Searching near this address. Edit it if it's off, then tap Set area.";
      } else $("where").textContent = "Using your location.";
    } catch (e) {
      console.error(e);
      if (prefs.center === here) $("where").textContent = "Using your location. Its address couldn't be looked up.";
    }
  }, () => {
    $("locate").disabled = false;
    $("where").textContent = "Couldn't get your location. Allow it in the browser, or pick an area.";
  }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
});

/* ---------- Choosing places ---------- */
const NARROW = {
  cheaper: { label: "Cheaper", make() {
    const top = Math.max(...shown.map((p) => p.price || 0));
    return top > 1 && { label: `Under ${"$".repeat(top)}`, test: (p) => p.price && p.price < top };
  } },
  closer: { label: "Closer", make() {
    const avg = shown.reduce((s, p) => s + p.distance, 0) / shown.length;
    return { label: `Within ${distance(avg)}`, test: (p) => p.distance < avg };
  } },
  better: { label: "Higher rated", make() {
    const avg = shown.reduce((s, p) => s + (p.rating || 0), 0) / shown.length;
    return { label: `Above ${avg.toFixed(1)}`, test: (p) => p.rating > avg };
  } },
};
const distance = (d) => d < 1 ? `${Math.max(50, Math.round(d * 20) * 50)} m` : `${d.toFixed(1)} km`;
const fits = (p) => !hidden.has(p.id) && narrowing.every((n) => n.test(p));

// Random, but better-rated places with more ratings come up more often.
function weightedOrder(list) {
  const score = (p) => (((p.rating || 3.5) * p.ratings + 4 * 50) / (p.ratings + 50)) ** 4;
  return list.map((p) => [Math.random() ** (1 / score(p)), p]).sort((a, b) => b[0] - a[0]).map(([, p]) => p);
}
function deal() {
  const stay = shown.filter((p) => kept.has(p.id));
  const fresh = weightedOrder(pool.filter((p) => fits(p) && !seen.has(p.id) && !kept.has(p.id)));
  const next = [];
  // Kept places hold their spot; new ones fill around them.
  for (let i = 0; i < Math.max(prefs.count, stay.length); i++) {
    const current = shown[i];
    if (current && kept.has(current.id)) next.push(current);
    else if (fresh.length && next.length + stay.filter((p) => !next.includes(p)).length < prefs.count) next.push(fresh.shift());
  }
  for (const p of stay) if (!next.includes(p)) next.push(p);
  shown = next;
  shown.forEach((p) => seen.add(p.id));
  winner = null;
}
const unseen = () => pool.filter((p) => fits(p) && !seen.has(p.id)).length;

function explain(e) {
  const m = String(e?.message || e);
  if (m === "network") return "Couldn't reach Google. Check your connection and try again.";
  if (/quota|RESOURCE_EXHAUSTED|429/i.test(m)) return "Today's Google search limit is used up. Try again tomorrow.";
  if (/^key$|PERMISSION_DENIED|API key|ApiNotActivated|referer|403/i.test(m)) return "Google refused the key. Check that it allows this site and the Google APIs listed in the README.";
  return "The search didn't work. Try again in a moment.";
}

async function find(scroll) {
  const mine = ++run;
  picking = false;
  pool = []; shown = []; seen = new Set(); kept = new Set(); narrowing = []; winner = null;
  draw();
  $("status").textContent = "Finding food…";
  if (scroll) $("table").scrollIntoView();
  try {
    const found = await search({ ...prefs });
    if (mine !== run) return;
    pool = found;
    deal();
    draw();
    if (scroll) $("table").scrollIntoView();
  } catch (e) {
    if (mine !== run) return;
    console.error(e);
    $("status").textContent = explain(e);
  }
}

function toggleNarrow(key, rule) {
  const i = narrowing.findIndex((n) => n.key === key);
  if (i >= 0) narrowing.splice(i, 1);
  else narrowing.push({ key, ...rule });
  // Everything is back in play under the new rules, including places already seen.
  kept = new Set(shown.filter((p) => kept.has(p.id) && fits(p)).map((p) => p.id));
  shown = shown.filter((p) => kept.has(p.id));
  seen = new Set();
  deal();
  draw();
  [...$("narrow").children].find((b) => b.dataset.key === key)?.focus();
}

$("refresh").addEventListener("click", () => {
  if (!unseen()) seen = new Set(shown.map((p) => p.id));
  if (!unseen()) seen = new Set();
  deal();
  draw();
  $("table").scrollIntoView();
});

$("pick").addEventListener("click", async () => {
  if (picking || !shown.length) return;
  const mine = run;
  picking = true; winner = null; draw();
  const choice = Math.floor(Math.random() * shown.length);
  if (shown.length > 1 && !matchMedia("(prefers-reduced-motion:reduce)").matches) {
    const steps = shown.length * 3 + choice;
    for (let i = 0; i <= steps; i++) {
      $("pick").textContent = shown[i % shown.length].name;
      await new Promise((r) => setTimeout(r, 60 + 200 * (i / steps) ** 3));
      if (mine !== run) return;
    }
  }
  picking = false;
  winner = shown[choice].id;
  draw();
  const li = $("plates").children[choice];
  li.scrollIntoView({ block: "center" });
  li.querySelector("h2").focus({ preventScroll: true });
});

/* ---------- Drawing ---------- */
function reviewNode(r) {
  return el("div", { className: "review" },
    el("p", { className: "clamp" }, r.text),
    el("p", { className: "by" }, link(r.url, r.by), r.rating ? `, ${r.rating} out of 5` : "", r.when ? `, ${r.when}` : ""));
}
function dish(p) {
  // Shows the photo, or the dish name in Chinese if there isn't one.
  const blank = () => el("div", { className: "food", ariaHidden: "true", lang: "zh-Hant" }, p.glyph || "食");
  let food = blank();
  if (p.photo) {
    food = el("img", { className: "food", alt: `Photo from ${p.name}`, loading: "lazy", src: p.photo.url });
    food.addEventListener("error", () => food.replaceWith(blank()));
  }
  const isKept = kept.has(p.id), won = winner === p.id;
  const [first, ...more] = p.reviews;
  const dishes = dishesFrom(p.reviews);
  const li = el("li", { className: "dish" + (winner && !won ? " dim" : "") },
    el("div", { className: "photo" }, food,
      p.photo?.by && el("p", { className: "photo-by" }, "Photo by ", link(p.photo.by.uri, p.photo.by.displayName)),
      won && el("span", { className: "stamp" }, "This one!")),
    el("div", {},
      el("h2", { tabIndex: -1 }, p.name),
      el("ul", { className: "facts" },
        el("li", { className: "rate" }, p.rating ? `★ ${p.rating.toFixed(1)}` : "Not rated yet"),
        p.ratings > 0 && el("li", {}, `${p.ratings.toLocaleString("en-CA")} rating${p.ratings === 1 ? "" : "s"}`),
        p.price && el("li", {}, "$".repeat(p.price)),
        el("li", {}, distance(p.distance)),
        el("li", {}, p.type)),
      dishes.length > 0 && el("p", { className: "dishes" }, el("span", {}, "Dishes in good reviews: "), dishes.join(", ")),
      first ? reviewNode(first) : el("p", { className: "review by" }, "No written reviews available."),
      more.length > 0 && el("details", {}, el("summary", { className: "more" }, `${more.length} more review${more.length === 1 ? "" : "s"}`), ...more.map(reviewNode)),
      el("div", { className: "dish-actions" },
        p.url && link(p.url, "Google Maps"),
        el("button", { type: "button", className: "keep", ariaPressed: String(isKept), disabled: picking, onclick() {
          kept.has(p.id) ? kept.delete(p.id) : kept.add(p.id);
          this.ariaPressed = String(kept.has(p.id));
          this.textContent = kept.has(p.id) ? "Kept" : "Keep";
          drawStatus();
        } }, isKept ? "Kept" : "Keep"),
        el("button", { type: "button", disabled: picking, ariaLabel: `Never show ${p.name}`, onclick() {
          hidden.add(p.id);
          save(HIDDEN, [...hidden]);
          kept.delete(p.id);
          // Swap only this plate.
          const i = shown.indexOf(p);
          const [next] = weightedOrder(pool.filter((x) => fits(x) && !seen.has(x.id)));
          next ? shown.splice(i, 1, next) : shown.splice(i, 1);
          if (next) seen.add(next.id);
          winner = null;
          draw();
          ($("plates").children[Math.min(i, shown.length - 1)]?.querySelector("h2") || $("refresh")).focus();
        } }, "Never show"))));
  return li;
}
function drawStatus() {
  const n = shown.length, left = unseen();
  const won = shown.find((p) => p.id === winner);
  $("refresh-label").textContent = !left && n ? "Start over" : kept.size ? "Refresh the rest" : "Refresh";
  $("refresh").disabled = picking || (n > 0 && kept.size >= n && n >= prefs.count);
  $("status").textContent = won ? `Go to ${won.name}.`
    : !pool.length ? "Nothing matched. Try a wider distance, a lower rating or fewer ticks."
    : !n ? (narrowing.length ? "Nothing left after narrowing. Turn one of these off." : "You've hidden everything that matched. Change your order or clear saved preferences.")
    : `${n} ${n === 1 ? "place" : "places"} for you, ${left ? `${left} more waiting` : "and that's everything that fits"}.`;
}
function draw() {
  $("plates").replaceChildren(...shown.map(dish));
  $("actions").hidden = !shown.length;
  $("pick").disabled = picking;
  $("pick").textContent = "Pick for us";
  $("credit").hidden = isDemo || !shown.length;
  drawStatus();

  const buttons = [];
  const add = (key, label, pressed, rule) => {
    const b = el("button", { type: "button", ariaPressed: String(pressed), disabled: picking, onclick: () => toggleNarrow(key, rule) }, label);
    b.dataset.key = key;
    buttons.push(b);
  };
  for (const [key, n] of Object.entries(NARROW)) {
    const on = narrowing.find((x) => x.key === key);
    if (on) add(key, on.label, true);
    else {
      const rule = shown.length && n.make();
      if (rule) add(key, n.label, false, rule);
    }
  }
  for (const n of narrowing.filter((x) => x.key.startsWith("no:"))) add(n.key, n.label, true);
  for (const type of new Set(shown.map((p) => p.type))) {
    const label = `No ${type.replace(/ (restaurant|store|shop)$/i, "")}`;
    if (type !== "Restaurant") add(`no:${type}`, label, false, { label, test: (p) => p.type !== type });
  }
  $("narrow").hidden = !buttons.length || !pool.length;
  $("narrow").replaceChildren(...buttons);
}

// The bottom bar stays out of the way until the order form is scrolled past.
function placeBar() {
  $("actions").classList.toggle("away", document.querySelector("#slip > .primary").getBoundingClientRect().bottom > 0);
}
addEventListener("scroll", placeBar, { passive: true });
addEventListener("resize", placeBar);
placeBar();

/* ---------- Start ---------- */
drawSlip();
$("demo").hidden = !isDemo;
// Samples are free, so show some right away. Google searches wait for a tap.
if (isDemo) find(false);
else $("status").textContent = "Tick your order, then tap Find food.";
