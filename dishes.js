// Google has no menu or dish data, so this spots dish names in the reviews it
// shares. Add a dish as "name" or "name|other spelling|another".
const LIST = `
har gow|ha gow|har gao|ha gao|shrimp dumplings|shrimp dumpling|prawn dumplings
siu mai|siu mei|shumai|shu mai|siew mai|sui mai
BBQ pork buns|bbq pork bun|char siu bao|barbecue pork bun|bbq bun
pineapple buns|pineapple bun|bolo bao
egg tarts|egg tart|custard tart
rice rolls|rice roll|cheung fun|rice noodle roll
chicken feet|phoenix claws
turnip cake|radish cake|daikon cake
sticky rice|lo mai gai
spring rolls|spring roll
soup dumplings|soup dumpling|xiao long bao|xlb|xiaolongbao
potstickers|potsticker|gyoza|pan fried dumpling
steamed spareribs|sparerib|spare rib
salted egg yolk buns|salted egg yolk bun|lava bun|custard bun
Peking duck|beijing duck
roast duck|roasted duck|bbq duck
roast pork|crispy pork|roasted pork|siu yuk|pork belly
char siu|bbq pork|barbecue pork
soy sauce chicken|soya chicken
Hainanese chicken|hainan chicken|chicken rice
sweet and sour pork|sweet & sour pork
kung pao chicken|kung pao
mapo tofu
salt and pepper squid|pepper squid
congee|jook
fried rice
beef brisket|brisket
wonton noodles|wonton noodle|wonton soup|wontons|wonton
beef noodle soup|beef noodles|beef noodle
hand-pulled noodles|hand pulled noodle|lamian
dan dan noodles|dan dan|dandan
chow mein
chow fun|ho fun
biang biang noodles|biang biang
lamb skewers|lamb skewer|cumin lamb
hot pot|hotpot
popcorn chicken|salt and pepper chicken
pork chop|pork chops
braised pork rice|lu rou fan|minced pork rice
stinky tofu
oyster omelette|oyster omelet|oyster pancake
green onion pancake|scallion pancake
sushi
sashimi
aburi|oshi sushi|oshi
omakase
ramen
udon
soba
tempura
takoyaki
okonomiyaki
yakitori
unagi|eel
katsu|tonkatsu
donburi|chirashi
Korean fried chicken|fried chicken
bibimbap
bulgogi
galbi|kalbi|short ribs|short rib
tofu stew|soondubu|sundubu
tteokbokki|topokki|rice cakes
japchae
kimchi stew|kimchi jjigae
seafood pancake|pajeon
pho
banh mi
bun bo hue
vermicelli bowl|vermicelli
salad rolls|salad roll|fresh rolls
lemongrass chicken|lemongrass pork
butter chicken
tikka masala
tandoori chicken|tandoori
biryani
samosas|samosa
naan
palak paneer|saag paneer|paneer
dal|daal|dahl
dosa
vindaloo
pakoras|pakora
fish and chips|fish & chips|fish n chips
clam chowder|chowder
Dungeness crab|crab
lobster
oysters|oyster
mussels
scallops|scallop
prawns|spot prawns
calamari|squid
halibut
black cod|sablefish
salmon
geoduck
burger|burgers|cheeseburger|smash burger
poutine
fries|french fries
onion rings
chicken wings|wings
steak
pizza
pasta|spaghetti|carbonara
tacos|taco
eggs benedict|eggs benny|benny|bennies
French toast
pancakes|pancake
waffles|waffle
avocado toast
omelette|omelet
bubble tea|boba|milk tea
fruit tea
matcha latte|matcha
taro milk|taro
brown sugar milk
Hong Kong milk tea|hk milk tea
shaved ice|bingsu|snow ice
mango pudding
mango sago|mango pomelo
tofu pudding|douhua
sesame soup|black sesame
crepes|crepe|mille crepe
cheesecake
tiramisu
gelato|ice cream|soft serve
croissants|croissant
doughnuts|donut|donuts|doughnut
`;

const plain = (s) => s.toLowerCase().replace(/[\s-]+/g, " ");
const nameOf = new Map();
for (const line of LIST.trim().split("\n")) {
  const names = line.split("|");
  for (const n of names) nameOf.set(plain(n), names[0]);
}
// Longest first, so "beef noodle soup" wins over "beef noodle".
const pattern = new RegExp(
  `(?<![\\p{L}])(${[...nameOf.keys()].sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "[\\s-]+")).join("|")})(?![\\p{L}])`, "giu");

// Up to three dishes named in good reviews, most-mentioned first.
export function dishesFrom(reviews) {
  const count = new Map();
  for (const r of reviews) {
    if (r.rating != null && r.rating < 4) continue;
    const found = new Set();
    for (const [m] of r.text.matchAll(pattern)) {
      found.add(nameOf.get(plain(m)));
    }
    for (const d of found) count.set(d, (count.get(d) || 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([d]) => d[0].toUpperCase() + d.slice(1));
}
