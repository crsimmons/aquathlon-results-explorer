import io
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from threading import Barrier, Event, Lock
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
            self.assertEqual(params["specification_id"], ["353"])
            self.assertNotIn("region_id", params)
            self.assertNotIn("category_id", params)
            if params["start_date"] == ["1900-01-01"]:
                self.assertEqual(params["end_date"], ["2099-12-31"])
                if params["page"] == ["1"]:
                    return self.reply([
                        event(300, "2000-06-01", "Africa"),
                        event(101, None, "Asia"),
                        event(200, "2024-03-01", "Europe"),
                    ], last_page=2)
                self.assertEqual(params["page"], ["2"])
                return self.reply([
                    event(201, "2025-04-01", "Europe", mixed=True),
                    event(100, "2026-07-01", "Asia"),
                ], last_page=2)
            self.assertEqual(params["start_date"], ["2025-01-01"])
            self.assertEqual(params["end_date"], ["2025-12-31"])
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

    def test_parallel_requests_are_bounded_and_complete_one_event_at_a_time(self):
        programs = [
            fetch.Program(event_id, program_id, "25-29 Female AG", False)
            for event_id, first in ((100, 1), (200, 4))
            for program_id in range(first, first + 3)
        ]
        barriers = {100: Barrier(2), 200: Barrier(2)}
        second_finished = {100: Event(), 200: Event()}
        lock = Lock()
        in_flight = 0
        peak = 0
        completed = []

        def request(path):
            nonlocal in_flight, peak
            _, event_id, _, program_id, _ = path.split("/")
            event_id, program_id = int(event_id), int(program_id)
            with lock:
                if event_id == 200:
                    self.assertTrue({1, 2, 3}.issubset(completed))
                in_flight += 1
                peak = max(peak, in_flight)
            try:
                if program_id in (1, 2, 4, 5):
                    barriers[event_id].wait(timeout=5)
                if program_id in (1, 4):
                    self.assertTrue(second_finished[event_id].wait(timeout=5))
                return {"data": {"event_id": event_id, "prog_id": program_id, "results": []}}
            finally:
                with lock:
                    in_flight -= 1
                    completed.append(program_id)
                if program_id in (2, 5):
                    second_finished[event_id].set()

        with (patch.object(fetch, "discover_events", return_value=[]),
              patch.object(fetch, "discover_programs", return_value=programs),
              patch.object(self.api, "request", new=request),
              patch.object(fetch, "ThreadPoolExecutor", wraps=ThreadPoolExecutor) as pool):
            fetch.fetch_results(self.api, 2025, self.output, concurrency=2)
        pool.assert_called_once_with(max_workers=2)
        self.assertEqual(peak, 2)
        self.assertLess(completed.index(2), completed.index(1))
        self.assertEqual(
            [json.loads(line)["prog_id"] for line in self.output.read_text().splitlines()],
            [1, 2, 3, 4, 5, 6],
        )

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
        self.assertEqual(run.call_args.kwargs, {"concurrency": 5, "archive_events": None})

    def test_cli_updates_multiple_distinct_years_even_if_one_fails(self):
        argv = ["fetch_world_triathlon_results.py", "--concurrency", "3", "2022", "2024", "2022", "2026"]
        with (patch.object(sys, "argv", argv),
              patch.dict(fetch.os.environ, {"WORLD_TRIATHLON_API_KEY": "fixture-key"}, clear=True),
              patch.object(fetch, "fetch_results", side_effect=[None, fetch.FetchError("offline"), None]) as run):
            self.assertEqual(fetch.main(), 1)
        self.assertEqual(
            [(call.args[1], call.args[2].name) for call in run.call_args_list],
            [(2022, "aquathlon-2022.jsonl"), (2024, "aquathlon-2024.jsonl"), (2026, "aquathlon-2026.jsonl")],
        )
        self.assertTrue(all(call.kwargs == {"concurrency": 3, "archive_events": None} for call in run.call_args_list))
        self.assertIn("Could not update 2024 results: offline", sys.stderr.getvalue())

    def test_all_years_reads_archive_once_and_updates_only_years_with_results(self):
        directory = self.output.parent
        directory.mkdir()
        old_snapshot = directory / "aquathlon-2024.jsonl"
        old_snapshot.write_text("Previous 2024 results\n")
        argv = ["fetch_world_triathlon_results.py", "--all-years", "--concurrency", "2"]
        with (patch.object(sys, "argv", argv),
              patch.dict(fetch.os.environ, {"API_KEY": "fixture-key"}, clear=True),
              patch.object(fetch, "RESULTS_DIR", directory)):
            self.assertEqual(fetch.main(), 0)
        expected = {2000: [3001], 2025: [2011, 2012], 2026: [1001]}
        for year, program_ids in expected.items():
            lines = (directory / f"aquathlon-{year}.jsonl").read_text().splitlines()
            self.assertEqual([json.loads(line)["prog_id"] for line in lines], program_ids)
        self.assertEqual(old_snapshot.read_text(), "Previous 2024 results\n")
        self.assertEqual(len(list(directory.iterdir())), 4)
        self.assertEqual(self.requests.count("events"), 2)
        self.assertNotIn("events/101/programs", self.requests)

    def test_all_years_cannot_be_combined_with_explicit_years(self):
        argv = ["fetch_world_triathlon_results.py", "--all-years", "2025"]
        with patch.object(sys, "argv", argv), self.assertRaises(SystemExit) as raised:
            fetch.main()
        self.assertEqual(raised.exception.code, 2)
        self.assertIn("--all-years cannot be combined with explicit years", sys.stderr.getvalue())
