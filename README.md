# Richmond Eats

Tick what you feel like and get a few places to eat around Richmond, BC. Refresh, narrow down, or let it pick.

A static site with no build step, server or database. Preferences and places you choose to never see are saved in your browser.

## Run it locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Without a Google key it shows made-up sample restaurants.

## Show real restaurants

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project and turn on billing.
2. Enable **Maps JavaScript API**, **Places API (New)** and **Geocoding API** (which turns "Use my location" into an address).
3. Create an API key and restrict it:
   - Websites: your site's address, such as `https://YOUR-NAME.github.io/*`
   - APIs: only the three above
4. In the Google Maps Platform **Quotas** page, set daily limits. This is what stops charges; a budget alert only emails you. See below for numbers.
5. In this repo, open **Settings > Secrets and variables > Actions** and add a repository secret named `GOOGLE_MAPS_API_KEY`.
6. In **Settings > Pages**, set **Source** to **GitHub Actions**.
7. In the **Actions** tab, open **Publish site** and click **Run workflow**. Later pushes to `main` publish by themselves.

The secret keeps the key out of the repo, but the published site still sends it to every visitor's browser. The restrictions and daily limits in steps 3 and 4 are what protect it.

## Google's free usage

Check [current pricing](https://developers.google.com/maps/billing-and-pricing/pricing) first. Free monthly use when this was written:

| What the site does | Free per month | Used by |
| --- | --- | --- |
| Search with ratings and reviews (Text Search Enterprise + Atmosphere) | 1,000 | 1 per craving ticked, each time you tap Find food with a new order |
| Photos (Place Details Photos) | 1,000 | 1 per restaurant photo shown |
| Look up a typed area (Text Search Pro) | 5,000 | 1 per lookup |
| Show the address for "Use my location" (Geocoding) | 10,000 | 1 per tap |

A limit of 32 a day for Text Search and 32 a day for photos stays under 1,000 a month. Refreshing and narrowing reuse the last search, but each new photo counts. When photos run out, a Chinese character takes the photo's place.

## Good to know

- Google shares up to 5 reviews per place and chooses which. The site puts the newest of those first.
- Dietary options are search matches, not guarantees.
- Google has no menu data. Dishes are names spotted in the 4 and 5 star reviews it shares, using the list in `dishes.js`. A place with none named shows none.
