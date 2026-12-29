// Where restaurants come from: Google when a key is set, otherwise samples.
// Both sources return the same plain objects, so app.js never cares which.
import { GOOGLE_MAPS_API_KEY } from "./config.js";

export const isDemo = !GOOGLE_MAPS_API_KEY;

export const CRAVINGS = [
  { id: "dimsum", name: "Dim sum", zh: "點心", q: "dim sum restaurant" },
  { id: "bbq", name: "Cantonese BBQ", zh: "燒臘", q: "Cantonese BBQ restaurant" },
  { id: "hotpot", name: "Hot pot", zh: "火鍋", q: "hot pot restaurant" },
  { id: "noodles", name: "Noodles", zh: "麵", q: "Chinese noodle restaurant" },
  { id: "taiwanese", name: "Taiwanese", zh: "台灣菜", q: "Taiwanese restaurant" },
  { id: "japanese", name: "Japanese", zh: "日本菜", q: "Japanese sushi restaurant" },
  { id: "korean", name: "Korean", zh: "韓國菜", q: "Korean restaurant" },
  { id: "vietnamese", name: "Vietnamese", zh: "越南菜", q: "Vietnamese pho restaurant" },
  { id: "indian", name: "Indian", zh: "印度菜", q: "Indian restaurant" },
  { id: "seafood", name: "Seafood", zh: "海鮮", q: "seafood restaurant" },
  { id: "burgers", name: "Burgers", zh: "漢堡", q: "burger restaurant" },
  { id: "brunch", name: "Brunch", zh: "早午餐", q: "brunch restaurant" },
  { id: "bubbletea", name: "Bubble tea", zh: "珍奶", q: "bubble tea shop" },
  { id: "dessert", name: "Dessert", zh: "甜品", q: "dessert cafe" },
];

export const AREAS = [
  { id: "golden", name: "Golden Village", lat: 49.184, lng: -123.133 },
  { id: "alexandra", name: "Alexandra Road", lat: 49.1795, lng: -123.128 },
  { id: "centre", name: "Richmond Centre", lat: 49.1666, lng: -123.1364 },
  { id: "steveston", name: "Steveston", lat: 49.1247, lng: -123.182 },
];

const PRICES = ["FREE", "INEXPENSIVE", "MODERATE", "EXPENSIVE", "VERY_EXPENSIVE"];
const EATERY = /restaurant|cafe|coffee|tea|dessert|ice_cream|bakery|meal_|food_court|(^|_)(bar|pub|diner|deli)$/;

export function km(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

let library;
function google() {
  library ??= new Promise((resolve, reject) => {
    window.gm_authFailure = () => reject(new Error("key"));
    window.__mapsReady = () => window.google.maps.importLibrary("places").then(resolve, reject);
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_MAPS_API_KEY)}&v=weekly&loading=async&libraries=places&callback=__mapsReady`;
    s.onerror = () => reject(new Error("network"));
    document.head.append(s);
  }).catch((e) => { library = undefined; throw e; });
  return library;
}

function fromGoogle(p, center) {
  const at = { lat: p.location.lat(), lng: p.location.lng() };
  const photo = p.photos?.[0];
  const price = PRICES.indexOf(p.priceLevel);
  return {
    id: p.id,
    name: p.displayName || "Unnamed place",
    type: p.primaryTypeDisplayName || "Restaurant",
    address: p.formattedAddress || "",
    rating: p.rating ?? null,
    ratings: p.userRatingCount ?? 0,
    price: price > 0 ? price : null,
    distance: km(center, at),
    url: p.googleMapsURI,
    photo: photo && { url: photo.getURI({ maxWidth: 1000, maxHeight: 1000 }), by: photo.authorAttributions?.[0] },
    reviews: (p.reviews || [])
      .filter((r) => r.text)
      .sort((a, b) => (b.publishTime || 0) - (a.publishTime || 0))
      .map((r) => ({
        text: r.text, rating: r.rating, when: r.relativePublishTimeDescription,
        by: r.authorAttribution?.displayName || "Google user", url: r.authorAttribution?.uri,
      })),
  };
}

async function searchGoogle(prefs) {
  const { Place } = await google();
  const { center, radius } = prefs;
  const dLat = radius / 111.32;
  const dLng = dLat / Math.cos((center.lat * Math.PI) / 180);
  const queries = prefs.cravings.length
    ? prefs.cravings.map((id) => CRAVINGS.find((c) => c.id === id).q)
    : ["restaurant"];
  // One billable request per craving; each brings back up to 20 places.
  const found = await Promise.all(queries.map((q) => Place.searchByText({
    textQuery: [...prefs.diets, q].join(" "),
    fields: ["id", "displayName", "formattedAddress", "location", "rating", "userRatingCount", "priceLevel",
      "primaryTypeDisplayName", "types", "businessStatus", "googleMapsURI", "photos", "reviews"],
    locationRestriction: {
      north: center.lat + dLat, south: center.lat - dLat,
      east: center.lng + dLng, west: center.lng - dLng,
    },
    maxResultCount: 20,
    language: "en",
    region: "ca",
    ...(prefs.openNow && { isOpenNow: true }),
    ...(prefs.rating && { minRating: prefs.rating }),
    ...(prefs.budget && { priceLevels: PRICES.slice(1, prefs.budget + 1) }),
  })));
  const byId = new Map();
  for (const { places } of found) {
    for (const p of places) {
      const closed = p.businessStatus && p.businessStatus !== "OPERATIONAL";
      if (!closed && p.location && p.types?.some((t) => EATERY.test(t))) byId.set(p.id, fromGoogle(p, center));
    }
  }
  return [...byId.values()].filter((p) => p.distance <= radius);
}

export async function findArea(text) {
  if (isDemo) throw new Error("demo-area");
  const { Place } = await google();
  const { places } = await Place.searchByText({
    textQuery: text, fields: ["displayName", "location"], maxResultCount: 1, region: "ca",
    locationBias: { center: AREAS[2], radius: 30000 },
  });
  if (!places[0]?.location) throw new Error("no-area");
  return { lat: places[0].location.lat(), lng: places[0].location.lng() };
}

// The street address for a location, or "" if Google can't say.
export async function addressAt(at) {
  if (isDemo) return "";
  await google();
  const { Geocoder } = await window.google.maps.importLibrary("geocoding");
  const { results } = await new Geocoder().geocode({ location: at, language: "en" });
  const best = results.find((r) => r.types.some((t) => /street_address|premise/.test(t))) || results[0];
  // Street and city are enough; drop province, postal code and country.
  return best ? best.formatted_address.split(", ").slice(0, 2).join(", ") : "";
}

// Made-up places: name, cravings, type, price, rating, ratings, lat, lng, diets, open now, review
const SAMPLES = [
  ["Sample Jade Steamer", ["dimsum"], "Dim sum restaurant", 2, 4.4, 1210, 49.1832, -123.1345, [], 1, "Har gow came out hot and the skins held together. Go before 11 on weekends."],
  ["Sample Morning Cart", ["dimsum", "brunch"], "Dim sum restaurant", 1, 4.1, 640, 49.1702, -123.1370, ["vegetarian"], 1, "Still uses carts. The turnip cake is the one to wait for."],
  ["Sample Lantern Tea House", ["dimsum"], "Cantonese restaurant", 3, 4.6, 890, 49.1768, -123.1262, ["vegetarian", "gluten-free"], 0, "Quiet room, good for grandparents. Book ahead."],
  ["Sample Red Hook BBQ", ["bbq"], "Barbecue restaurant", 1, 4.5, 730, 49.1811, -123.1310, [], 1, "Crackling on the pork was perfect. Cash was faster at the till."],
  ["Sample Golden Goose", ["bbq", "noodles"], "Cantonese restaurant", 1, 4.2, 415, 49.1650, -123.1390, [], 1, "Duck on rice, big portion, done in ten minutes."],
  ["Sample Bubbling Table", ["hotpot"], "Hot pot restaurant", 3, 4.5, 1520, 49.1789, -123.1275, ["vegetarian"], 1, "Four broths in one pot. The sauce bar alone is worth it."],
  ["Sample Copper Pot", ["hotpot"], "Hot pot restaurant", 2, 4.0, 380, 49.1865, -123.1290, ["halal"], 0, "Lamb was sliced to order. Gets loud after 7."],
  ["Sample Hand Pull", ["noodles"], "Noodle restaurant", 1, 4.6, 980, 49.1775, -123.1330, ["halal"], 1, "You can watch them pull the noodles. Clear, peppery broth."],
  ["Sample Wonton Counter", ["noodles"], "Noodle restaurant", 1, 4.3, 560, 49.1698, -123.1355, [], 1, "Springy noodles, whole shrimp in every wonton."],
  ["Sample Night Alley", ["taiwanese", "bubbletea"], "Taiwanese restaurant", 1, 4.3, 670, 49.1822, -123.1362, ["vegetarian"], 1, "Popcorn chicken with basil, then a milk tea. Dinner sorted."],
  ["Sample Beef Noodle Lane", ["taiwanese", "noodles"], "Taiwanese restaurant", 2, 4.4, 505, 49.1741, -123.1287, [], 0, "Rich soup and tender shank. Ask for extra pickled greens."],
  ["Sample Tide Sushi", ["japanese", "seafood"], "Sushi restaurant", 2, 4.5, 820, 49.1252, -123.1835, ["gluten-free"], 1, "Salmon was excellent, and you can walk it off on the dock."],
  ["Sample Small Izakaya", ["japanese"], "Japanese restaurant", 2, 4.2, 290, 49.1671, -123.1402, [], 1, "Order the skewers and sit at the counter."],
  ["Sample Cedar Omakase", ["japanese"], "Japanese restaurant", 4, 4.8, 210, 49.1803, -123.1351, [], 0, "Twelve courses, each better than the last. A birthday place."],
  ["Sample Seoul Grill", ["korean"], "Korean restaurant", 2, 4.3, 610, 49.1717, -123.1361, ["halal"], 1, "Refilled the banchan three times without asking."],
  ["Sample Tofu Stew House", ["korean"], "Korean restaurant", 1, 4.4, 450, 49.1799, -123.1305, ["vegetarian", "vegan"], 1, "Arrives at a full boil. Perfect on a rainy night."],
  ["Sample Pho Corner", ["vietnamese", "noodles"], "Vietnamese restaurant", 1, 4.2, 700, 49.1630, -123.1366, ["gluten-free"], 1, "Broth tastes like it has been going all night."],
  ["Sample Lemongrass", ["vietnamese"], "Vietnamese restaurant", 2, 4.0, 260, 49.1300, -123.1760, ["vegan", "vegetarian"], 1, "The vegan rolls disappeared first at our table."],
  ["Sample Tandoor Road", ["indian"], "Indian restaurant", 2, 4.5, 530, 49.1680, -123.1200, ["halal", "vegetarian", "vegan"], 1, "Smoky naan and a dal I still think about."],
  ["Sample Spice Dock", ["indian"], "Indian restaurant", 2, 4.1, 340, 49.1262, -123.1790, ["vegetarian", "gluten-free"], 0, "Butter chicken with real heat if you ask."],
  ["Sample Wharf Fish and Chips", ["seafood"], "Seafood restaurant", 2, 4.4, 1430, 49.1238, -123.1842, [], 1, "Crisp halibut, eaten outside while guarding it from gulls."],
  ["Sample Crab Palace", ["seafood"], "Seafood restaurant", 4, 4.3, 760, 49.1785, -123.1268, [], 1, "Crab two ways and enough left for tomorrow."],
  ["Sample Smash Stand", ["burgers"], "Hamburger restaurant", 1, 4.4, 390, 49.1655, -123.1350, ["halal"], 1, "Lacy edges, soft bun, no nonsense."],
  ["Sample Island Grill", ["burgers", "brunch"], "Hamburger restaurant", 2, 4.0, 280, 49.1770, -123.1390, ["vegetarian", "vegan"], 1, "Good veggie patty that holds together."],
  ["Sample Harbour Eggs", ["brunch"], "Brunch restaurant", 2, 4.5, 870, 49.1249, -123.1808, ["vegetarian", "gluten-free"], 1, "Worth the wait for the smoked salmon benny."],
  ["Sample Pearl Lab", ["bubbletea"], "Bubble tea store", 1, 4.3, 520, 49.1815, -123.1338, ["vegetarian", "vegan"], 1, "Pearls are warm and chewy. Half sugar is plenty."],
  ["Sample Oolong Club", ["bubbletea"], "Bubble tea store", 1, 4.6, 310, 49.1688, -123.1375, ["vegetarian"], 1, "You can actually taste the tea."],
  ["Sample Mango Snow", ["dessert"], "Dessert shop", 1, 4.5, 690, 49.1793, -123.1320, ["vegetarian", "gluten-free"], 1, "One shaved ice feeds two. Or one, no judgement."],
  ["Sample Black Sesame", ["dessert", "bubbletea"], "Dessert shop", 1, 4.2, 240, 49.1710, -123.1340, ["vegetarian", "vegan"], 0, "Hot sesame soup, open late."],
];

function searchSamples(prefs) {
  return SAMPLES.map(([name, cravings, type, price, rating, ratings, lat, lng, diets, open, text], i) => ({
    id: `sample-${i}`, name, cravings, type, price, rating, ratings, diets, open, address: "Richmond, BC",
    distance: km(prefs.center, { lat, lng }),
    glyph: CRAVINGS.find((c) => c.id === cravings[0]).zh,
    reviews: [
      { text, rating: Math.round(rating), when: "a week ago", by: "Sample reviewer" },
      { text: "Friendly staff and quick service. Parking took a few laps.", rating: 4, when: "a month ago", by: "Another sample reviewer" },
    ],
  })).filter((p) =>
    p.distance <= prefs.radius && p.rating >= prefs.rating &&
    (!prefs.budget || p.price <= prefs.budget) && (!prefs.openNow || p.open) &&
    (!prefs.cravings.length || prefs.cravings.some((c) => p.cravings.includes(c))) &&
    prefs.diets.every((d) => p.diets.includes(d)));
}

// Results stay in memory for this visit, so repeating a search costs nothing.
const cache = new Map();
export async function search(prefs) {
  if (isDemo) return searchSamples(prefs);
  const key = JSON.stringify([[...prefs.cravings].sort(), [...prefs.diets].sort(), prefs.center.lat, prefs.center.lng,
    prefs.radius, prefs.rating, prefs.budget, prefs.openNow]);
  if (!cache.has(key)) cache.set(key, await searchGoogle(prefs));
  return cache.get(key);
}
