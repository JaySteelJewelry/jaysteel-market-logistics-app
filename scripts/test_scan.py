#!/usr/bin/env python3
"""Unit tests for scripts/opportunities.py — run in CI via `python3 scripts/test_scan.py`.
No network: everything tested here is a pure parser/extractor function."""
import os, sys, unittest
from datetime import date, datetime, time, timedelta
from email.utils import format_datetime
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import importlib.util
spec = importlib.util.spec_from_file_location(
    "opp", os.path.join(os.path.dirname(os.path.abspath(__file__)), "opportunities.py"))
opp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(opp)

TODAY = opp.TODAY


class TestKeep(unittest.TestCase):
    def test_keeps_vendor_market(self):
        self.assertTrue(opp.keep("Riverside Artisan Market", "vendors wanted"))

    def test_keeps_tabling_college(self):
        self.assertTrue(opp.keep("Campus Tabling Day", "", "college"))

    def test_rejects_career_fair(self):
        self.assertFalse(opp.keep("Spring Career Fair", ""))
        self.assertFalse(opp.keep("Orientation", "", "college"))

    def test_rejects_meeting_board(self):
        self.assertFalse(opp.keep("City Council Meeting"))


class TestMk(unittest.TestCase):
    SRC = ("Test City", "civic", "https://x", "city", "Jacksonville", "Duval", "FL")

    def test_basic_shape(self):
        it = opp.mk(self.SRC, "River Market", TODAY, "https://x/1")
        self.assertEqual(it["title"], "River Market")
        self.assertEqual(it["state"], "FL")
        self.assertEqual(it["date"], TODAY.isoformat())
        self.assertEqual(it["source"], "Test City")
        self.assertIn("id", it)

    def test_college_kind_retags_tabling(self):
        src = ("KSU", "engage", "https://k", "college", "Kennesaw", "Cobb", "GA")
        it = opp.mk(src, "Table for sorority week at the Student Center", TODAY, "u")
        self.assertEqual(it["type"], "tabling")

    def test_rejects_out_of_horizon(self):
        self.assertIsNone(opp.mk(self.SRC, "Far Future Market", TODAY + timedelta(days=400), "u"))

    def test_marks_vendor_match(self):
        it = opp.mk(self.SRC, "Food Truck Festival Vendors Needed", TODAY, "u")
        self.assertTrue(it["vendorMatch"])


class TestJsonLd(unittest.TestCase):
    def test_extracts_events(self):
        html = ('<script type="application/ld+json">'
                '{"@context":"http://schema.org","@type":"Event","name":"Fall Bazaar",'
                '"startDate":"2026-11-21T10:00","url":"https://x/event",'
                '"location":{"@type":"Place","name":"Town Green","address":{"addressLocality":"Savannah","addressRegion":"GA"}}}'
                '</script>')
        evs = list(opp._jsonld_events(html))
        self.assertEqual(len(evs), 1)
        self.assertEqual(evs[0]["name"], "Fall Bazaar")
        self.assertEqual(evs[0]["startDate"], "2026-11-21T10:00")

    def test_p_jsonld_fixture(self):
        d = TODAY + timedelta(days=14)
        fixture = ('<html><head><script type="application/ld+json">'
                   '{"@context":"https://schema.org","@type":"Event","name":"Savannah Riverfront Artisan Market",'
                   f'"startDate":"{d.isoformat()}T10:00","url":"https://example.org/savannah-market",'
                   '"location":{"@type":"Place","name":"Riverfront Plaza"},'
                   '"description":"Vendors wanted, booths from $45",'
                   '"offers":{"@type":"Offer","price":45,"url":"https://forms.example.org/booth-application"}}'
                   '</script></head><body></body></html>')
        src = ("VendorsMap: Savannah", "jsonld", "https://vendorsmap.com/cities/savannah-ga",
               "market", "Savannah", "Chatham", "GA")
        with patch.object(opp, "fetch", return_value=fixture):
            out = opp.p_jsonld(src)
        self.assertEqual(len(out), 1)
        it = out[0]
        self.assertEqual(it["feed"], "jsonld")
        self.assertEqual(it["title"], "Savannah Riverfront Artisan Market")
        self.assertEqual(it["date"], d.isoformat())
        self.assertEqual(it["location"], "Riverfront Plaza")
        self.assertEqual(it["fee"], "$45")
        self.assertEqual(it["registration_url"], "https://forms.example.org/booth-application")
        self.assertEqual(it["state"], "GA")


class TestLocalistParse(unittest.TestCase):
    def test_parses_events_and_skips_non_vendor(self):
        d = TODAY + timedelta(days=14)
        start = datetime.combine(d, time(10, 0), tzinfo=opp.TZ).isoformat()
        fixture = (
            '{"events":['
            '{"event":{"title":"Osprey Artisan Market",'
            '"description_text":"Local vendors wanted on the Green.",'
            '"localist_url":"https://events.unf.edu/event/osprey-market",'
            '"location_name":"Osprey Plaza",'
            f'"event_instances":[{{"event_instance":{{"start":"{start}","all_day":false}}}}]}}}},'
            '{"event":{"title":"Board of Trustees Meeting","description_text":"",'
            '"localist_url":"https://events.unf.edu/event/board",'
            f'"event_instances":[{{"event_instance":{{"start":"{start}","all_day":false}}}}]}}}}'
            '],"page":{"total":1}}')
        src = ("UNF Events", "localist", "https://events.unf.edu", "college",
               "Jacksonville", "Duval", "FL")
        with patch.object(opp, "fetch", return_value=fixture):
            out = opp.p_localist(src)
        self.assertEqual(len(out), 1)
        it = out[0]
        self.assertEqual(it["feed"], "localist")
        self.assertEqual(it["title"], "Osprey Artisan Market")
        self.assertEqual(it["date"], d.isoformat())
        self.assertEqual(it["time"], "10:00 AM")
        self.assertEqual(it["location"], "Osprey Plaza")
        self.assertEqual(it["url"], "https://events.unf.edu/event/osprey-market")
        self.assertEqual(it["state"], "FL")


class TestEngageParse(unittest.TestCase):
    def test_parses_rss_and_skips_non_vendor(self):
        d = TODAY + timedelta(days=14)
        when = format_datetime(datetime.combine(d, time(10, 0), tzinfo=opp.TZ))
        fixture = (
            '<?xml version="1.0"?>'
            '<rss version="2.0" xmlns:events="events"><channel>'
            '<item><title>Campus Tabling Day at the Student Center</title>'
            '<description>Vendors wanted. Tables for local makers.</description>'
            '<link>https://stetson.campuslabs.com/engage/event/1</link>'
            f'<events:start>{when}</events:start>'
            '<events:location>Student Center</events:location></item>'
            '<item><title>Spring Career Fair</title>'
            '<description>Meet employers.</description>'
            '<link>https://stetson.campuslabs.com/engage/event/2</link>'
            f'<events:start>{when}</events:start></item>'
            '</channel></rss>')
        src = ("Stetson University (Engage)", "engage",
               "https://stetson.campuslabs.com/engage/events.rss", "college",
               "DeLand", "Volusia", "FL")
        with patch.object(opp, "fetch", return_value=fixture):
            out = opp.p_engage(src)
        self.assertEqual(len(out), 1)
        it = out[0]
        self.assertEqual(it["feed"], "engage")
        self.assertEqual(it["title"], "Campus Tabling Day at the Student Center")
        self.assertEqual(it["type"], "tabling")
        self.assertEqual(it["date"], d.isoformat())
        self.assertEqual(it["time"], "10:00 AM")
        self.assertEqual(it["location"], "Student Center")
        self.assertEqual(it["url"], "https://stetson.campuslabs.com/engage/event/1")


class TestCivicParse(unittest.TestCase):
    def test_parses_calendar_and_skips_meeting(self):
        d = TODAY + timedelta(days=14)
        day = d.strftime("%A, %B %d, %Y")
        fixture = (
            '<?xml version="1.0"?><rss version="2.0"><channel>'
            '<item><title>DeLand Artisan Market</title>'
            '<description>Vendors wanted. Booths from $30.</description>'
            '<link>https://www.deland.org/Calendar.aspx?EID=1</link>'
            f'<EventDates>{day}</EventDates>'
            '<EventTimes>9:00 AM - 1:00 PM</EventTimes>'
            '<Location>City Hall Plaza</Location></item>'
            '<item><title>City Commission Meeting</title>'
            '<description>Regular meeting.</description>'
            '<link>https://www.deland.org/Calendar.aspx?EID=2</link>'
            f'<EventDates>{day}</EventDates></item>'
            '</channel></rss>')
        src = ("City of DeLand", "civic", "https://www.deland.org", "city",
               "DeLand", "Volusia", "FL")
        with patch.object(opp, "fetch", return_value=fixture):
            out = opp.p_civic(src)
        self.assertEqual(len(out), 1)
        it = out[0]
        self.assertEqual(it["feed"], "civic")
        self.assertEqual(it["title"], "DeLand Artisan Market")
        self.assertEqual(it["date"], d.isoformat())
        self.assertEqual(it["time"], "9:00 AM - 1:00 PM")
        self.assertEqual(it["location"], "City Hall Plaza")
        self.assertEqual(it["url"], "https://www.deland.org/Calendar.aspx?EID=1")


class TestRssParse(unittest.TestCase):
    def test_parses_feed_and_fixes_link(self):
        d = TODAY + timedelta(days=14)
        when = format_datetime(datetime.combine(d, time(10, 0), tzinfo=opp.TZ))
        fixture = (
            '<?xml version="1.0"?><rss version="2.0"><channel>'
            '<item><title><![CDATA[DeLand Holiday Craft Fair]]></title>'
            '<description><![CDATA[Vendors wanted. Booth fee $45.]]></description>'
            '<link>http://www.volusia.org/events/holiday-fair</link>'
            f'<pubDate>{when}</pubDate></item>'
            '<item><title>Board of County Commissioners</title>'
            '<description>Regular session.</description>'
            '<link>http://www.volusia.org/events/board</link>'
            f'<pubDate>{when}</pubDate></item>'
            '</channel></rss>')
        src = ("Volusia County", "rss", "https://www.volusia.org/resources/eventfeed.php",
               "county", "DeLand", "Volusia", "FL")
        with patch.object(opp, "fetch", return_value=fixture):
            out = opp.p_rss(src)
        self.assertEqual(len(out), 1)
        it = out[0]
        self.assertEqual(it["feed"], "rss")
        self.assertEqual(it["title"], "DeLand Holiday Craft Fair")
        self.assertEqual(it["date"], d.isoformat())
        self.assertEqual(it["url"], "https://www.volusia.org/events/holiday-fair")
        self.assertEqual(it["state"], "FL")


class TestSearchParse(unittest.TestCase):
    def test_keeps_only_clean_vendor_leads(self):
        rows = [
            ("Savannah Riverfront Artisan Market Vendor Application",
             "https://www.example.org/savannah-vendor-app",
             "Booths from $45. Apply to be a vendor."),
            ("What is a craft fair? Definition and meaning",
             "https://www.example.org/what-is",
             "Definition of a craft fair."),
            ("Riverside Market Vendor Application",
             "https://www.youtube.com/watch?v=1",
             "Vendor booths in a market."),
        ]
        src = ("Search: Savannah markets", "search", "Savannah GA market vendor application",
               "market", "Savannah", "Chatham", "GA")
        with patch.object(opp, "search", return_value=rows), patch.object(opp.time, "sleep"):
            out = opp.p_search(src)
        self.assertEqual(len(out), 1)
        it = out[0]
        self.assertEqual(it["title"], "Savannah Riverfront Artisan Market Vendor Application")
        self.assertEqual(it["url"], "https://www.example.org/savannah-vendor-app")
        self.assertEqual(it["origin"], "search")
        self.assertEqual(it["city"], "Savannah")
        self.assertEqual(it["state"], "GA")
        self.assertIsNone(it["date"])


class TestAllevents(unittest.TestCase):
    def test_parses_events_and_filters_non_vendor(self):
        d = TODAY + timedelta(days=14)
        fixture = f'''
        <script type="application/ld+json">{{"@type":"Event","name":"Riverside Artisan Market",
          "startDate":"{d.isoformat()}T10:00","url":"https://allevents.in/fl/market1",
          "location":{{"@type":"Place","name":"Town Green","address":{{"addressLocality":"Jacksonville","addressRegion":"FL"}}}},
          "description":"Vendors wanted, booths from $45"}}</script>
        <script type="application/ld+json">{{"@type":"Event","name":"Live Comedy Night",
          "startDate":"{d.isoformat()}T20:00","url":"https://allevents.in/fl/comedy",
          "description":"Stand up show"}}</script>
        '''
        src = ("AllEvents: Florida", "allevents", "u", "market", "", "", "FL")
        out = opp._allevents_parse(src, fixture)
        self.assertEqual(len(out), 1)
        it = out[0]
        self.assertEqual(it["title"], "Riverside Artisan Market")
        self.assertEqual(it["date"], d.isoformat())
        self.assertEqual(it["state"], "FL")
        self.assertEqual(it["feed"], "allevents")

    def test_skips_past_and_horizon_events(self):
        fixture = ('<script type="application/ld+json">{"@type":"Event","name":"Old Market",'
                   '"startDate":"2020-01-01","url":"u1"}</script>'
                   '<script type="application/ld+json">{"@type":"Event","name":"Far Market",'
                   '"startDate":"2038-01-01","url":"u2"}</script>')
        src = ("AllEvents: Florida", "allevents", "u", "market", "", "", "FL")
        self.assertEqual(opp._allevents_parse(src, fixture), [])


class TestDdgParse(unittest.TestCase):
    def test_parses_redirect_links(self):
        fixture = ('<div class="result">'
                   '<a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.example.org%2Fapply">'
                   'Vendor Application</a>'
                   '<a class="result__snippet" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.example.org%2Fapply">Booths from $45</a>'
                   '</div>')
        rows = opp.ddg_results(fixture)
        self.assertEqual(len(rows), 1)
        title, url, sni = rows[0]
        self.assertEqual(url.rstrip("/"), "https://www.example.org/apply")
        self.assertIn("Vendor", title)
        self.assertIn("$45", sni)


class TestBingParse(unittest.TestCase):
    def test_parses_b_algo_results(self):
        fixture = ('<ol id="b_results"><li class="b_algo">'
                   '<h2><a href="https://www.example.org/vendors">River Market — Apply to Vend</a></h2>'
                   '<p>Booths from $45. Application deadline Nov 30.</p>'
                   '</li></ol>')
        rows = opp.bing_results(fixture)
        self.assertEqual(len(rows), 1)
        title, url, sni = rows[0]
        self.assertIn("River Market", title)
        self.assertEqual(url, "https://www.example.org/vendors")
        self.assertIn("$45", sni)

    def test_unwraps_bing_redirect(self):
        import base64, urllib.parse
        target = "https://www.example.org/apply"
        wrapped = "https://www.bing.com/ck/a?!&u=" + urllib.parse.quote(base64.b64encode(target.encode()).decode())
        self.assertEqual(opp.real_url(wrapped), target)

    def test_keeps_undecodable_bing_link(self):
        wrapped = "https://www.bing.com/ck/a?&amp;&amp;p=abc123"
        self.assertEqual(opp.real_url(wrapped), "https://www.bing.com/ck/a?&&p=abc123")


class TestVetParse(unittest.TestCase):
    def test_full_extraction(self):
        d = TODAY + timedelta(days=14)
        apply_by = (TODAY + timedelta(days=7)).strftime("%B %d, %Y")
        html = f"""<html><head>
        <script type="application/ld+json">
        {{"@context":"http://schema.org","@type":"Event","name":"Holiday Makers Market",
         "startDate":"{d.isoformat()}T09:00","url":"https://www.example.org/event/123",
         "location":{{"@type":"Place","name":"Old Town Hall","address":{{"addressLocality":"Athens","addressRegion":"GA"}}}},
         "offers":{{"@type":"Offer","price":"45.00","url":"https://forms.example.org/booth-application"}}}}
        </script></head><body>
        <h1>Holiday Makers Market</h1>
        <p>Apply by {apply_by}. Fee $45.</p>
        <a href="/vendor-application" class="btn">Apply to Vend</a>
        <a href="mailto:booth@example.org">booth@example.org</a>
        </body></html>"""
        it = {"city": "", "state": ""}
        upd = opp.vet_parse(html, "https://www.example.org/event/123", it)
        self.assertTrue(upd["verified"])
        self.assertIn("verifiedAt", upd)
        self.assertEqual(upd["date"], d.isoformat())
        self.assertEqual(upd["registration_url"], "https://forms.example.org/booth-application")
        self.assertEqual(upd["city"], "Athens")
        self.assertEqual(upd["state"], "GA")
        self.assertEqual(upd["email"], "booth@example.org")
        self.assertTrue(upd["fee"])

    def test_registration_link_fallback_resolves_relative(self):
        html = '<a href="/apply/booth">Vendor Booth Application</a>'
        upd = opp.vet_parse(html, "https://www.example.org/events/1", {})
        self.assertEqual(upd["registration_url"], "https://www.example.org/apply/booth")
        self.assertTrue(upd["verified"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
