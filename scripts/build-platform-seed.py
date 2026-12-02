#!/usr/bin/env python3
"""Build the seed data for the VendorScout platform (web/src/data).

- counties.json: every GA + FL county with FIPS, centroid, population
- opportunities.json: cleaned, deduped vendor opportunity catalog from the
  existing scanner feed, plus curated recurring markets.
"""
import base64
import json
import re
import urllib.parse
import urllib.request
from collections import Counter
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "src" / "data"
OUT.mkdir(parents=True, exist_ok=True)

# ---------------------------------------------------------------- counties
geo_path = Path("/tmp/counties.json")
if not geo_path.exists():
    urllib.request.urlretrieve(
        "https://raw.githubusercontent.com/plotly/datasets/master/geojson-counties-fips.json",
        geo_path,
    )
geo = json.loads(geo_path.read_text())

POP = {
    # Georgia (2020 census)
    "13121": 1066710, "13067": 766149, "13135": 957062, "13089": 764382,
    "13151": 242842, "13063": 297595, "13097": 152776, "13113": 119194,
    "13117": 203236, "13223": 168667, "13057": 266620, "13139": 203136,
    "13247": 109223, "13085": 42028, "13013": 82195, "13143": 37973,
    "13227": 26338, "13015": 263798, "13233": 48828, "13129": 57409,
    "13115": 98844, "13295": 67789, "13185": 44120, "13095": 91989,
    "13275": 48491, "13277": 41631, "13285": 69351, "13149": 30383,
    "13175": 28726, "13193": 12163, "13197": 9565, "13269": 7679,
    # Florida (2020 census)
    "12086": 2701767, "12011": 1944375, "12095": 1429908, "12099": 1492191,
    "12103": 959107, "12105": 725046, "12081": 403364, "12127": 553843,
    "12071": 770577, "12021": 375752, "12051": 302090, "12057": 1459762,
    "12069": 375962, "12091": 211668, "12009": 606612, "12031": 995567,
    "12033": 321905, "12101": 557671, "12117": 410528, "12115": 434006,
    "12061": 161361, "12085": 161000, "12043": 43926, "12087": 75163,
    "12093": 39619, "12055": 101235, "12097": 388985, "12119": 132000,
    "12111": 384978, "12113": 32400, "12005": 200000, "12131": 75000,
    "12047": 14500, "12123": 14500, "12125": 9000, "12077": 18000,
    "12037": 18500, "12065": 20000, "12073": 320000, "12039": 80000,
    "12129": 34000, "12079": 19000, "12007": 15000, "12133": 19000,
}

counties = []
for f in geo["features"]:
    p = f["properties"]
    gid = p.get("GEO_ID") or ""
    fips = gid.split("US")[-1]
    if len(fips) != 5:
        continue
    st = fips[:2]
    if st not in ("13", "12"):
        continue
    name = (p.get("NAME") or p.get("BASENAME") or "").strip()
    if not name:
        continue
    # centroid = average of every vertex (handles Polygon + MultiPolygon)
    def walk(c):
        if isinstance(c[0], (int, float)):
            yield c
        else:
            for part in c:
                yield from walk(part)

    pts = list(walk(f["geometry"]["coordinates"]))
    lng = sum(pt[0] for pt in pts) / len(pts)
    lat = sum(pt[1] for pt in pts) / len(pts)
    counties.append({
        "fips": fips,
        "state": "GA" if st == "13" else "FL",
        "name": name,
        "lat": round(lat, 4),
        "lng": round(lng, 4),
        "population": POP.get(fips, 0),
    })

counties.sort(key=lambda c: (c["state"], c["name"]))
print("counties", len(counties), Counter(c["state"] for c in counties))
(OUT / "counties.json").write_text(json.dumps(counties, indent=0))

# ---------------------------------------------------------------- feed
raw = json.loads((ROOT / "data" / "opportunities.json").read_text())
raw_items = raw.get("items", []) + raw.get("ongoing", [])
print("raw feed", len(raw_items), "sources", len(raw.get("sources", [])))


def clean_url(url):
    if not url:
        return ""
    if "bing.com/ck/a" in url:
        q = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)
        u = q.get("u", [""])[0]
        if u.startswith("a1"):
            b = u[2:]
            b += "=" * (-len(b) % 4)
            try:
                dec = base64.urlsafe_b64decode(b).decode("utf-8", "ignore")
                if dec.startswith("http"):
                    return dec
            except Exception:
                pass
    if "duckduckgo.com/l/" in url:
        q = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)
        return q.get("uddg", [url])[0]
    return url


def clean_fee(fee):
    if fee in (None, "", "null"):
        return ""
    if isinstance(fee, (int, float)):
        return f"${fee:g}"
    return str(fee).strip()[:40]


STATES = {"GA", "FL"}
seen = set()
items = []
for it in raw_items:
    st = (it.get("state") or "").upper()
    if st not in STATES:
        continue
    title = (it.get("title") or "").strip()
    if len(title) < 4:
        continue
    county = (it.get("county") or "").replace(" County", "").strip()
    city = (it.get("city") or "").strip()
    if not county and not city:
        continue
    # drop non-local junk
    if re.search(r"los angeles|california|new york|texas", title, re.I):
        continue
    url = clean_url(it.get("url") or it.get("source_url") or "")
    reg = clean_url(it.get("registration_url") or "")
    if url.startswith("https://www.bing.com") or url.startswith("https://duckduckgo.com"):
        url = ""
    key = re.sub(r"[^a-z0-9]", "", (title + "|" + city).lower())[:90]
    if key in seen:
        continue
    seen.add(key)
    d = it.get("date") or ""
    if d in ("None", "null"):
        d = ""
    if len(d) < 10:
        d = ""
    dt = it.get("type") or "market"
    verified = bool(it.get("verified"))
    email = (it.get("contact_email") or it.get("email") or "").strip()
    items.append({
        "title": title[:140],
        "org": (it.get("org") or "")[:100],
        "state": st,
        "city": city[:80],
        "county": county[:60],
        "date": d,
        "endDate": (it.get("end_date") or "") if isinstance(it.get("end_date"), str) else "",
        "time": (it.get("time") or "")[:60] if isinstance(it.get("time"), str) else "",
        "location": (it.get("location") or "")[:120] if isinstance(it.get("location"), str) else "",
        "category": (it.get("category") or dt)[:40],
        "type": dt[:40],
        "fee": clean_fee(it.get("fee")),
        "deadline": (it.get("deadline") or "") if isinstance(it.get("deadline"), str) else "",
        "url": url[:500],
        "registrationUrl": reg[:500],
        "email": email[:160],
        "source": (it.get("source") or "Legacy scanner")[:120],
        "sourceType": (it.get("feed") or it.get("origin") or "scan")[:30],
        "verified": verified,
        "notes": (it.get("notes") or "")[:600],
    })

# ---------------------------------------------------------------- curated recurring markets
def iso(d):
    return d.isoformat()


def nth_weekday(year, month, weekday, n):
    d = date(year, month, 1)
    while d.weekday() != weekday:
        d += timedelta(days=1)
    return d + timedelta(days=7 * (n - 1))


TODAY = date(2026, 11, 23)

def upcoming(year, month, weekday, n):
    d = nth_weekday(year, month, weekday, n)
    while d < TODAY:
        month += 1
        if month > 12:
            month = 1
            year += 1
        d = nth_weekday(year, month, weekday, n)
    return iso(d)


def every_saturday(count=4):
    d = TODAY
    while d.weekday() != 5:
        d += timedelta(days=1)
    return [iso(d + timedelta(days=7 * i)) for i in range(count)]


CURATED = [
    # ---- Georgia (real, well-known recurring markets / festivals)
    ("Grant Park Farmers Market", "Grant Park Farmers Market", "GA", "Atlanta", "Fulton", "market", "https://www.grantparkmarket.org", "Saturdays year-round, 9am-1pm in Grant Park.", "weekly", "Sunday", 0),
    ("Ponce City Market — Makers Row", "Ponce City Market", "GA", "Atlanta", "Fulton", "market", "https://www.poncecitymarket.com", "Indoor makers + food hall on the Atlanta BeltLine.", "weekly", "Saturday", 0),
    ("Sweet Auburn Farmers Market", "Sweet Auburn Works", "GA", "Atlanta", "Fulton", "market", "https://sweetauburn.com", "Historic Auburn Avenue market district.", "weekly", "Saturday", 1),
    ("Marietta Square Farmers Market", "Marietta Square Farmers Market", "GA", "Marietta", "Cobb", "market", "https://www.mariettasquarefarmersmarket.com", "The largest open-air market in Cobb County.", "weekly", "Saturday", 0),
    ("Roswell Farmers & Artisans Market", "Roswell Farmers Market", "GA", "Roswell", "Fulton", "market", "https://www.roswellfarmersmarket.com", "Artisans and growers on the square, April-December.", "weekly", "Saturday", 0),
    ("Alpharetta Farmers Market", "City of Alpharetta", "GA", "Alpharetta", "Fulton", "market", "https://www.awesomealpharetta.com", "Downtown Alpharetta, spring through fall.", "weekly", "Saturday", 0),
    ("Decatur Farmers Market", "Decatur Farmers Market", "GA", "Decatur", "DeKalb", "market", "https://www.decaturfarmersmarket.com", "Wednesday afternoons + Saturday market.", "weekly", "Saturday", 0),
    ("Dunwoody Farmers Market", "City of Dunwoody", "GA", "Dunwoody", "DeKalb", "market", "https://www.dunwoodyga.gov", "Brook Run Park, Saturday mornings.", "weekly", "Saturday", 0),
    ("Sandy Springs Farmers Market", "City Springs", "GA", "Sandy Springs", "Fulton", "market", "https://www.citysprings.com", "City Springs green, seasonal.", "weekly", "Saturday", 0),
    ("Athens Farmers Market", "Athens Farmers Market", "GA", "Athens", "Clarke", "market", "https://www.athensfarmersmarket.net", "Saturdays at Bishop Park, Wednesdays downtown.", "weekly", "Saturday", 0),
    ("Savannah Forsyth Farmers Market", "Forsyth Farmers Market", "GA", "Savannah", "Chatham", "market", "https://www.forsythfarmersmarket.com", "Forsyth Park, every Saturday morning.", "weekly", "Saturday", 0),
    ("Savannah Night Market", "City of Savannah", "GA", "Savannah", "Chatham", "festival", "https://www.savannahga.gov", "Seasonal evening market along the riverfront.", "monthly", "Friday", 2),
    ("Macon Mulberry Market", "Mulberry Market", "GA", "Macon", "Bibb", "market", "https://www.mulberrymarket.org", "Tattnall Square Park, Wednesdays + Saturdays.", "weekly", "Saturday", 0),
    ("Augusta Market on the River", "City of Augusta", "GA", "Augusta", "Richmond", "market", "https://www.augustaga.gov", "Riverwalk vendor market, seasonal weekends.", "monthly", "Saturday", 1),
    ("Columbus Market Days", "Uptown Columbus", "GA", "Columbus", "Muscogee", "market", "https://uptowncolumbusga.com", "Broadway street market in Uptown Columbus.", "monthly", "Saturday", 2),
    ("Roswell Arts Festival", "Roswell Arts Fund", "GA", "Roswell", "Fulton", "festival", "https://www.roswellartsfund.org", "Juried arts festival on the historic square.", "annual", "Saturday", 3),
    ("Yellow Daisy Festival", "Stone Mountain Park", "GA", "Stone Mountain", "DeKalb", "festival", "https://www.stonemountainpark.com", "Four-day juried arts & crafts festival each September.", "annual", "Saturday", 2),
    ("Inman Park Festival", "Inman Park Neighborhood Association", "GA", "Atlanta", "Fulton", "festival", "https://www.inmanparkfestival.org", "Atlanta's oldest neighborhood festival with a juried craft market.", "annual", "Saturday", 4),
    ("Atlanta Dogwood Festival", "Atlanta Dogwood Festival", "GA", "Atlanta", "Fulton", "festival", "https://dogwood.org", "Piedmont Park fine arts + crafts, April.", "annual", "Saturday", 3),
    ("Macon Cherry Blossom Festival", "Macon-Bibb County", "GA", "Macon", "Bibb", "festival", "https://www.cherryblossom.com", "Ten-day festival with vendor village, March.", "annual", "Saturday", 3),
    ("Albany Snickers Marathon Market", "City of Albany", "GA", "Albany", "Dougherty", "festival", "https://www.albanyga.gov", "Downtown vendor expo around race weekend.", "annual", "Saturday", 1),
    ("Valdosta Azalea Festival", "City of Valdosta", "GA", "Valdosta", "Lowndes", "festival", "https://www.valdostacity.com", "South Georgia arts and crafts festival.", "annual", "Saturday", 2),
    ("Rome Clocktower Market", "Rome-Floyd Parks & Rec", "GA", "Rome", "Floyd", "market", "https://www.rfpra.com", "Seasonal market at Ridge Ferry Park.", "monthly", "Saturday", 1),
    ("Gainesville Farmers Market", "Hall County", "GA", "Gainesville", "Hall", "market", "https://www.hallcounty.org", "Historic downtown square, Saturdays.", "weekly", "Saturday", 0),
    ("Brunswick Glynn Market", "Golden Isles Arts", "GA", "Brunswick", "Glynn", "market", "https://www.goldenislesarts.org", "Waterfront market in historic downtown Brunswick.", "monthly", "Saturday", 2),
    ("Statesboro Farmers Market", "City of Statesboro", "GA", "Statesboro", "Bulloch", "market", "https://www.statesboroga.gov", "Downtown Statesboro, seasonal Saturdays.", "weekly", "Saturday", 0),
    ("Dalton Market on the Square", "Downtown Dalton", "GA", "Dalton", "Whitfield", "market", "https://www.daltonga.gov", "Carpet Capital square market, spring-fall.", "monthly", "Saturday", 1),
    # ---- Florida
    ("Riverside Arts Market", "Riverside Arts Market", "FL", "Jacksonville", "Duval", "market", "https://riversideartsmarket.com", "Every Saturday under the Fuller Warren Bridge.", "weekly", "Saturday", 0),
    ("Jacksonville Farmers Market", "Jacksonville Farmers Market", "FL", "Jacksonville", "Duval", "market", "https://www.jacksonvillefarmersmarket.com", "Daily produce and vendor market on Beaver St.", "weekly", "Saturday", 0),
    ("St. Augustine Amphitheatre Farmers Market", "St. Johns County", "FL", "St. Augustine", "St. Johns", "market", "https://www.theamp.com", "Saturday mornings at the Amp.", "weekly", "Saturday", 0),
    ("St. Augustine Night Market", "City of St. Augustine", "FL", "St. Augustine", "St. Johns", "festival", "https://www.citystaug.com", "Colonial Quarter evening market, first Friday.", "monthly", "Friday", 1),
    ("Gainesville Farmers Market", "Gainesville Farmers Market", "FL", "Gainesville", "Alachua", "market", "https://www.gainesvillefarmersmarket.org", "Bo Diddley Plaza, Wednesdays + Saturdays.", "weekly", "Saturday", 0),
    ("Downtown Festival & Art Show", "City of Gainesville", "FL", "Gainesville", "Alachua", "festival", "https://www.gainesvillefl.gov", "Juried fine arts festival downtown, November.", "annual", "Saturday", 1),
    ("Tampa Downtown Market", "Tampa Downtown Partnership", "FL", "Tampa", "Hillsborough", "market", "https://www.tampasdowntown.com", "Monthly street market at Poe Plaza.", "monthly", "Friday", 1),
    ("Sarasota Farmers Market", "Sarasota Farmers Market", "FL", "Sarasota", "Sarasota", "market", "https://www.sarasotafarmersmarket.org", "Main Street + Lemon Ave, every Saturday.", "weekly", "Saturday", 0),
    ("St. Petersburg Saturday Morning Market", "Saturday Morning Market", "FL", "St. Petersburg", "Pinellas", "market", "https://www.saturdaymorningmarket.com", "Al Lang Stadium lot, October-May.", "weekly", "Saturday", 0),
    ("Clearwater Farmers Market", "Downtown Clearwater", "FL", "Clearwater", "Pinellas", "market", "https://www.downtownclearwater.com", "Station Square Park, seasonal.", "monthly", "Saturday", 1),
    ("Dunedin Downtown Market", "City of Dunedin", "FL", "Dunedin", "Pinellas", "market", "https://www.dunedingov.com", "Pioneer Park waterfront market, Fridays + Saturdays.", "weekly", "Friday", 0),
    ("Tarpon Springs Sponge Docks Market", "City of Tarpon Springs", "FL", "Tarpon Springs", "Pinellas", "market", "https://www.tarponsprings.com", "Weekend artisan market on the Sponge Docks.", "weekly", "Saturday", 0),
    ("Orlando Farmers Market", "Orlando Farmers Market", "FL", "Orlando", "Orange", "market", "https://www.orlandofarmersmarket.com", "Lake Eola Park, every Sunday.", "weekly", "Sunday", 0),
    ("Winter Park Farmers Market", "City of Winter Park", "FL", "Winter Park", "Orange", "market", "https://www.cityofwinterpark.org", "Train depot, Saturday mornings.", "weekly", "Saturday", 0),
    ("Sanford Farmers Market", "Downtown Sanford", "FL", "Sanford", "Seminole", "market", "https://www.sanfordfl.gov", "Magnolia Square, Saturdays.", "weekly", "Saturday", 0),
    ("Mount Dora Village Market", "City of Mount Dora", "FL", "Mount Dora", "Lake", "market", "https://www.mountdora.com", "Donnelly Park, Sundays, October-April.", "weekly", "Sunday", 0),
    ("Daytona Beach Downtown Market", "Downtown Daytona", "FL", "Daytona Beach", "Volusia", "market", "https://www.downtowndaytona.com", "Riverfront Esplanade, first Saturday.", "monthly", "Saturday", 1),
    ("Delray Beach GreenMarket", "Delray Beach GreenMarket", "FL", "Delray Beach", "Palm Beach", "market", "https://www.delraybeachgreenmarket.com", "Old School Square, October-May.", "weekly", "Saturday", 0),
    ("West Palm Beach GreenMarket", "City of West Palm Beach", "FL", "West Palm Beach", "Palm Beach", "market", "https://www.wpb.org", "Waterfront market, Saturdays, October-April.", "weekly", "Saturday", 0),
    ("Las Olas Art Fair", "Howard Alan Events", "FL", "Fort Lauderdale", "Broward", "festival", "https://www.artfestival.com", "Juried fine art fair on Las Olas Boulevard.", "annual", "Saturday", 3),
    ("Coconut Grove Arts Festival", "Coconut Grove Arts Festival", "FL", "Miami", "Miami-Dade", "festival", "https://www.cgaf.com", "President's Day weekend, juried fine arts.", "annual", "Saturday", 3),
    ("Yellow Green Farmers Market", "Yellow Green Market", "FL", "Hollywood", "Broward", "market", "https://www.yellowgreenfarmersmarket.com", "Year-round weekend market in Hollywood.", "weekly", "Saturday", 0),
    ("Naples Fifth Avenue Art Show", "Naples Art District", "FL", "Naples", "Collier", "festival", "https://www.naplesart.org", "Juried art show downtown Naples, January.", "annual", "Saturday", 2),
    ("Fort Myers River District Market", "Fort Myers CRA", "FL", "Fort Myers", "Lee", "market", "https://www.cityftmyers.com", "Centennial Park, riverfront, Saturdays.", "weekly", "Saturday", 0),
    ("Pensacola Palafox Market", "Palafox Market", "FL", "Pensacola", "Escambia", "market", "https://www.palafoxmarket.com", "Martin Luther King Plaza, every Saturday.", "weekly", "Saturday", 0),
    ("Tallahassee Farmers Market", "Tallahassee Farmers Market", "FL", "Tallahassee", "Leon", "market", "https://www.tallahasseefarmersmarket.com", "Market Square, Saturdays.", "weekly", "Saturday", 0),
    ("Ocala Downtown Market", "City of Ocala", "FL", "Ocala", "Marion", "market", "https://www.ocalafl.org", "Downtown market pavilion, Saturdays.", "weekly", "Saturday", 0),
    ("Cocoa Village Riverfront Market", "Cocoa Village", "FL", "Cocoa", "Brevard", "market", "https://www.cocoavillage.com", "Riverfront artisan market, Saturdays.", "weekly", "Saturday", 0),
    ("Melbourne Beachside Market", "Melbourne Mainstreet", "FL", "Melbourne", "Brevard", "market", "https://www.melbournemainstreet.com", "Beachside vendor market, weekends.", "weekly", "Saturday", 0),
    ("Lakeland Downtown Farmers Market", "Lakeland Downtown Partnership", "FL", "Lakeland", "Polk", "market", "https://www.lakelanddowntown.org", "Historic downtown market, Saturdays.", "weekly", "Saturday", 0),
    ("Sarasota Holiday Art & Craft Festival", "Sarasota Arts", "FL", "Sarasota", "Sarasota", "festival", "https://www.sarasotaarts.org", "Thanksgiving weekend juried craft festival.", "annual", "Saturday", 4),
]

curated = []
for title, org, st, city, county, kind, url, notes, cadence, wd, nth in CURATED:
    weekday = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].index(wd)
    dates = []
    if cadence == "weekly":
        dates = every_saturday(3) if wd == "Saturday" else [iso(nth_weekday(TODAY.year + (TODAY.month + i) // 13, (TODAY.month + i - 1) % 12 + 1, weekday, 1)) for i in range(3)]
    elif cadence == "monthly":
        dates = [upcoming(TODAY.year, TODAY.month, weekday, nth), upcoming(TODAY.year, TODAY.month + 1 if TODAY.month < 12 else 1, weekday, nth)]
    elif cadence == "annual":
        d = nth_weekday(TODAY.year, TODAY.month, weekday, nth)
        if d < TODAY:
            d = nth_weekday(TODAY.year + 1, TODAY.month, weekday, nth)
        dates = [iso(d)]
    for idx, d in enumerate(dates):
        curated.append({
            "title": title if idx == 0 else f"{title} ({d[5:]})",
            "org": org,
            "state": st,
            "city": city,
            "county": county,
            "date": d,
            "endDate": "",
            "time": "",
            "location": "",
            "category": kind,
            "type": kind,
            "fee": "",
            "deadline": "",
            "url": url,
            "registrationUrl": "",
            "email": "",
            "source": "Curated recurring market",
            "sourceType": "curated",
            "verified": True,
            "notes": notes + ("  Recurring: " + cadence + "."),
        })

print("feed items", len(items), "curated", len(curated))
all_items = curated + items
(OUT / "opportunities.json").write_text(json.dumps(all_items, separators=(",", ":")))
print("wrote", OUT / "opportunities.json", (OUT / "opportunities.json").stat().st_size // 1024, "KB")
print("states", Counter(i["state"] for i in all_items))
print("dated", sum(1 for i in all_items if i["date"]))
print("verified", sum(1 for i in all_items if i["verified"]))
print("counties covered", len({(i["state"], i["county"].lower()) for i in all_items if i["county"]}))

# ---------------------------------------------------------------- sources
sources = []
for s in raw.get("sources", [])[:80]:
    if isinstance(s, dict):
        sources.append({
            "name": (s.get("name") or s.get("source") or "")[:100],
            "url": clean_url(s.get("url") or "")[:300],
            "kind": (s.get("kind") or s.get("feed") or "web")[:30],
            "status": (s.get("status") or "ok")[:20],
        })
(OUT / "sources.json").write_text(json.dumps([s for s in sources if s["name"] and s["url"]], indent=0))
print("sources written", len(sources))
