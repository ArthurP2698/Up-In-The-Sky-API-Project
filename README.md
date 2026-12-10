# Skyframe · Up in the Sky

[Open the live flight radar](https://skyframe-overhead-radar-qc.spryelm132.chatgpt.site). When the radar opens, allow location access to scan for the nearest aircraft. The radar centers on your device wherever the feeds have coverage.

A location-aware plane spotter written in HTML, CSS and JavaScript. The live radar opens at a 25-mile radius around the visitor. Select **Use my location** to identify aircraft near you, or **Try live in New York** to try the real feed without sharing your location.

## Run the project

**On a Mac:** unzip the project and double-click **Start-Skyframe.command**. It opens the local radar in your browser. Keep the terminal window open during use. If your Mac blocks the launcher, use the terminal command below.

**Preview without installing anything:** double-click **Open-Demo.html**. This self-contained preview lets you explore the six example flights, change the radar range, and select aircraft without sharing your location.

Install Node.js 20 or later. Open a terminal in this folder and run:

```sh
node server.mjs
```

Open <http://127.0.0.1:4173>. No npm install, API key or account is required for the configured public endpoints. Use HTTPS when hosting the app on another device so browser geolocation is available. Live operation needs the included backend. It requests aircraft data from receiver networks that may restrict cross-origin browser requests.

## How it works

1. The browser requests location access when the live page opens or you select **Use my location**. It sends coordinates rounded to two decimal places to the backend. The precise observation point stays in the browser.
2. The server queries OpenSky’s current state vectors in a bounding box around the rounded point. It converts altitude from meters to feet and speed from meters per second to knots. If OpenSky is unavailable or rate-limited, it tries adsb.fi and then adsb.lol. Those point-radius feeds also cover searches across the antimeridian. The app ignores grounded aircraft, reports without usable positions or altitudes, and positions over 60 seconds old.
3. The browser computes great-circle ground distance, sorts the results, and selects the closest aircraft. An aircraft within **one statute mile horizontally** meets the overhead rule. Radar range changes which nearby aircraft are shown. If you select another flight, **Follow nearest aircraft** restores automatic selection.
4. The selected flight can be enriched with an aircraft model, airline and an airport pair using adsbdb. Routes come from a callsign lookup and can be missing or out of date. Altitude is reported in feet, groundspeed in knots and ground track in degrees clockwise from north.
5. Each 15-second radar sweep starts a live refresh while the tab is visible. Markers move using reported groundspeed and track, and ease toward each new report. Ground distances and nearest-aircraft selection update once a second using the estimated positions. Estimates stop advancing 30 seconds after a position report. A missed scan retains the last report until it reaches the 60-second freshness limit. A ground report removes the aircraft immediately. Outages appear on screen. Demo flights are illustrative and never replace a failed live scan.

## Project files

| File | Purpose |
| --- | --- |
| public/index.html and public/style.css | Interface and responsive layout |
| public/app.mjs | Browser geolocation, live updates, detail lookups and aircraft selection |
| public/geo.mjs | Position filtering, distance calculations and New York demo |
| public/radar.mjs | North-up, selectable radar display |
| src/api.mjs | Point-radius API requests, rate limits, fallback and short-lived cache |
| server.mjs | Dependency-free local web server |
| build.mjs | Build a standalone fetch-handler Worker into dist/server/index.js |

## Data sources

- [OpenSky Network](https://opensky-network.org/) provides current aircraft state vectors through its [REST API](https://openskynetwork.github.io/opensky-api/rest.html).

- [adsb.fi](https://adsb.fi/) offers position data for personal, non-commercial use. [Endpoint documentation and terms](https://github.com/adsbfi/opendata).
- [adsb.lol](https://www.adsb.lol/) provides the alternate position feed under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). [API access and quotas](https://www.adsb.lol/docs/open-data/api/).
- [adsbdb](https://www.adsbdb.com/) supplies aircraft records and reported routes. Its documentation credits PlaneBase for aircraft data and David Taylor and Jim Mason for flight-route data. [API documentation](https://github.com/mrjackwills/adsbdb).

Aircraft reception, location accuracy and update intervals affect what the radar can detect. The app reports observed passes while the page is open.
