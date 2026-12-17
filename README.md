# Skyframe · Up in the Sky

[Open the live radar on GitHub Pages](https://arthurp2698.github.io/Up-In-The-Sky-API-Project/). Allow location access to see the closest freshly reported airborne aircraft within the selected 5-, 10-, or 25-mile radius, or choose **Try New York**.

GitHub Pages serves the interface, radar logic, fonts and artwork. The existing Skyframe flight-data service queries OpenSky and backup receiver networks. It receives coordinates rounded to two decimal places. The browser ranks recent reports by horizontal distance from the observation point. Coverage varies by location. Reported routes come from adsbdb callsign lookups when available.

The rebuilt site starts at `index.html` and uses the files in `radar/`. To run it locally with Node 20 or later, run `node server.mjs` and open the printed address. Run `node --test` to check the feed and distance calculations.

Skyframe gives OpenSky, adsb.fi and adsb.lol time to respond in sequence. A successful live scan refreshes every 15 seconds. During outages the radar freezes recorded positions, shows the original local date and time, and retries after 30, 60 and then 120 seconds. The tab remembers one scan for the rounded location in session storage when available. A recent GitHub snapshot can fill in when the tab has no scan or its scan is older. Recorded distances describe that scan only.
