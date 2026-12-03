import io
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bin"))
import fetch_world_triathlon_results as fetch


def event(id, date, region, mixed=False):
    specs = [{"cat_id": 353}]
    if mixed:
        specs.append({"cat_id": 1})
    return {"event_id": id, "event_date": date, "event_region_name": region, "event_specifications": specs}


def program(id, name="25-29 Female AG", **fields):
    return {"prog_id": id, "prog_name": name, "is_race": True, **fields}


class FetchWorldTriathlonTest(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.output = Path(self.temp.name) / "results" / "aquathlon-2025.jsonl"
        self.requests = []
        self.broken_path = None
        self.error_path = None
        self.api = fetch.WorldTriathlonAPI("fixture-key")
        for patcher in (patch.object(fetch, "urlopen", side_effect=self.fake_urlopen),
                        patch.object(sys, "stderr", new_callable=io.StringIO)):
            patcher.start()
            self.addCleanup(patcher.stop)

    def fake_urlopen(self, request, timeout):
        url = urlsplit(request.full_url)
        self.assertEqual(url.netloc, "api.triathlon.org")
        self.assertEqual(request.get_header("Apikey"), "fixture-key")
        self.assertEqual(timeout, 30)
        path = url.path.removeprefix("/v1/")
        self.requests.append(path)
        if path == self.broken_path:
            raise HTTPError(request.full_url, 503, "Service unavailable", None, None)
        if path == self.error_path:
            return self.reply(None, status="error")
        if path == "events":
            params = parse_qs(url.query)
            self.assertEqual(params["start_date"], ["2025-01-01"])
            self.assertEqual(params["end_date"], ["2025-12-31"])
            self.assertEqual(params["specification_id"], ["353"])
            self.assertNotIn("region_id", params)
            self.assertNotIn("category_id", params)
            if params["page"] == ["1"]:
                return self.reply([event(200, "2025-03-01", "Europe"), event(201, "2025-04-01", "Europe", mixed=True)], last_page=3)
            if params["page"] == ["2"]:
                return self.reply(None, last_page=3)
            self.assertEqual(params["page"], ["3"])
            return self.reply([
                event(200, "2025-03-01", "Europe"), event(300, "2025-06-01", "Africa"),
                event(101, "2025-07-01", "Asia", mixed=True), event(100, "2025-07-01", "Asia"),
            ], last_page=3)

        fixture = {
            "events/specifications": [{"cat_slug": "aquathlon", "cat_id": 353}],
            "events/100/programs": [program(1001)],
            "events/101/programs": None,
            "events/200/programs": [program(2001), program(2002, "Elite Women"), program(2003), program(2004)],
            "events/300/programs": [program(3001)],
            "events/201/programs": [
                program(2011, "Aquathlon Age Group Female 25-29"),
                program(2012, "25-29 Male AG"),
                program(2013, "25-29 Female AG", prog_distances=[{"segment": x} for x in ["Swim", "Bike", "Run"]]),
                program(2014, "Age Group Relay"),
                program(2015, "25-29 Open AG"),
                program(2016, team=True),
            ],
            "events/200/programs/2001/results": {"event_id": 200, "prog_id": 2001, "results": []},
            "events/200/programs/2003/results": None,
            "events/200/programs/2004/results": {"event_id": 200, "prog_id": 2004, "results": None},
            "events/300/programs/3001/results": {"event_id": 300, "prog_id": 3001, "results": [{"position": 1}]},
            "events/201/programs/2011/results": {"event_id": 201, "prog_id": 2011, "results": [{"position": 1}]},
            "events/201/programs/2012/results": {
                "event_id": 201, "prog_id": 2012, "results": [{"position": 1}],
                "headers": [{"segment": "leg1", "name": "Run"}, {"segment": "t1", "name": "T1"},
                            {"segment": "leg2", "name": "Swim"}, {"segment": "leg3", "name": "Run"}],
            },
            "events/201/programs/2015/results": {"event_id": 201, "prog_id": 2015, "results": []},
            "events/100/programs/1001/results": {"event_id": 100, "prog_id": 1001, "results": [{"position": 1}]},
        }
        self.assertIn(path, fixture, f"Unexpected request: {path}")
        return self.reply(fixture[path])

    @staticmethod
    def reply(data, **fields):
        return io.BytesIO(json.dumps({"data": data, **fields}).encode("utf-8"))

    def test_worldwide_export_paginates_and_skips_missing_data(self):
        fetch.fetch_results(self.api, 2025, self.output)
        rows = [json.loads(line) for line in self.output.read_text().splitlines()]
        self.assertEqual([row["prog_id"] for row in rows], [2001, 2011, 2012, 3001, 1001])
        self.assertEqual(rows[0]["results"], [])
        self.assertEqual(self.requests.count("events/200/programs"), 1)
        self.assertEqual(self.requests.count("events/201/programs/2012/results"), 1)
        self.assertEqual(sorted(path.name for path in self.output.parent.iterdir()), [self.output.name])
        self.assertIn("4 events, 5 programs", sys.stderr.getvalue())
        self.assertNotIn("fixture-key", sys.stderr.getvalue())

    def test_failed_download_leaves_previous_snapshot_untouched(self):
        self.output.parent.mkdir()
        self.output.write_text("previous results\n")
        self.broken_path = "events/100/programs/1001/results"
        with self.assertRaisesRegex(fetch.FetchError, "HTTP 503"):
            fetch.fetch_results(self.api, 2025, self.output)
        self.assertEqual(self.output.read_text(), "previous results\n")
        self.assertEqual(list(self.output.parent.iterdir()), [self.output])

    def test_api_error_with_null_data_is_not_treated_as_empty(self):
        self.error_path = "events/101/programs"
        with self.assertRaisesRegex(fetch.FetchError, "reported an API error"):
            fetch.fetch_results(self.api, 2025, self.output)
        self.assertFalse(self.output.exists())

    def test_cli_defaults_to_2026_and_accepts_the_existing_api_key_variable(self):
        with (patch.object(sys, "argv", ["fetch_world_triathlon_results.py"]),
              patch.dict(fetch.os.environ, {"API_KEY": "fixture-key"}, clear=True),
              patch.object(fetch, "fetch_results") as run):
            self.assertEqual(fetch.main(), 0)
        client, year, output = run.call_args.args
        self.assertEqual(client.api_key, "fixture-key")
        self.assertEqual(year, 2026)
        self.assertEqual(output, fetch.RESULTS_DIR / "aquathlon-2026.jsonl")

    def test_cli_updates_multiple_distinct_years_even_if_one_fails(self):
        argv = ["fetch_world_triathlon_results.py", "2022", "2024", "2022", "2026"]
        with (patch.object(sys, "argv", argv),
              patch.dict(fetch.os.environ, {"WORLD_TRIATHLON_API_KEY": "fixture-key"}, clear=True),
              patch.object(fetch, "fetch_results", side_effect=[None, fetch.FetchError("offline"), None]) as run):
            self.assertEqual(fetch.main(), 1)
        self.assertEqual(
            [(call.args[1], call.args[2].name) for call in run.call_args_list],
            [(2022, "aquathlon-2022.jsonl"), (2024, "aquathlon-2024.jsonl"), (2026, "aquathlon-2026.jsonl")],
        )
        self.assertIn("Could not update 2024 results: offline", sys.stderr.getvalue())
