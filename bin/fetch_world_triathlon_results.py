#!/usr/bin/env python3
"""Fetch World Triathlon age-group aquathlon results for the explorer."""

import argparse
import json
import os
import re
import sys
from dataclasses import dataclass
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

API_BASE = "https://api.triathlon.org/v1"
DEFAULT_YEAR = 2026
RESULTS_DIR = Path(__file__).resolve().parents[1] / "results"
AGE_GROUP = re.compile(r"\b(?:age[ -]group|AG)\b", re.IGNORECASE)
TEAM_OR_RELAY = re.compile(r"\b(?:relay|teams?)\b", re.IGNORECASE)
AQUATHLON = re.compile(r"\baquathlon\b", re.IGNORECASE)
OTHER_SPORT = re.compile(
    r"\b(?:triathlon|duathlon|aqua[ -]?bike|swim[ -]?run)\b", re.IGNORECASE
)


class FetchError(Exception):
    """The API request or the returned data could not be used."""


def progress(message: str) -> None:
    print(message, file=sys.stderr, flush=True)


def text(value: object) -> str:
    return value.strip() if isinstance(value, str) else ""


def read_id(value: object, description: str) -> int:
    if type(value) is not int or value < 1:
        raise FetchError(f"Invalid {description} in the World Triathlon response")
    return value


class WorldTriathlonAPI:
    def __init__(self, api_key: str):
        self.api_key = api_key

    def request(self, path: str, **params) -> dict:
        url = f"{API_BASE}/{path}"
        if params:
            url += f"?{urlencode(params)}"
        request = Request(url, headers={"Accept": "application/json"})
        request.add_unredirected_header("apikey", self.api_key)
        try:
            with urlopen(request, timeout=30) as response:
                payload = json.load(response)
        except HTTPError as error:
            raise FetchError(
                f"{path}: World Triathlon returned HTTP {error.code}"
            ) from error
        except (URLError, TimeoutError) as error:
            raise FetchError(
                f"{path}: could not reach World Triathlon ({error})"
            ) from error
        except (UnicodeError, json.JSONDecodeError) as error:
            raise FetchError(
                f"{path}: World Triathlon returned invalid JSON"
            ) from error
        if not isinstance(payload, dict) or "data" not in payload:
            raise FetchError(f"{path}: missing data in the World Triathlon response")
        return payload

    @staticmethod
    def rows(payload: dict, path: str) -> list[dict]:
        rows = payload["data"]
        if not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
            raise FetchError(f"{path}: expected a list of records")
        return rows

    def listing(self, path: str) -> list[dict]:
        return self.rows(self.request(path), path)

    def events(self, **params):
        page = 1
        while True:
            progress(f"  Fetching event page {page}…")
            response = self.request("events", page=page, **params)
            last_page = response.get("last_page")
            if last_page is None:
                last_page = 1
            if type(last_page) is not int or last_page < page:
                raise FetchError(
                    "events: invalid last_page in the World Triathlon response"
                )
            yield from self.rows(response, "events")
            if page == last_page:
                return
            page += 1


def lookup_id(
    api: WorldTriathlonAPI, path: str, field: str, name: str, id_field: str
) -> int:
    matches = [row for row in api.listing(path) if row.get(field) == name]
    if len(matches) != 1:
        raise FetchError(
            f"{path}: expected exactly one entry for {name!r}, found {len(matches)}"
        )
    return read_id(matches[0].get(id_field), f"ID for {name}")


def discover_events(api: WorldTriathlonAPI, year: int) -> list[tuple[dict, bool]]:
    aquathlon = lookup_id(
        api, "events/specifications", "cat_slug", "aquathlon", "cat_id"
    )
    worlds = lookup_id(
        api, "events/categories", "cat_slug", "world-championships", "cat_id"
    )
    europe = lookup_id(api, "federations/regions", "region_name", "Europe", "region_id")
    filters = {
        "start_date": f"{year}-01-01",
        "end_date": f"{year}-12-31",
        "specification_id": aquathlon,
    }
    events = {}
    for scope, params in (
        ("the World Championships", {"category_id": worlds}),
        ("events in Europe", {"region_id": europe}),
    ):
        progress(f"Searching for {scope}…")
        for event in api.events(**filters, **params):
            specs = event.get("event_specifications") or []
            matches = [
                aquathlon in (spec.get("cat_id"), spec.get("cat_parent_id"))
                for spec in specs
            ]
            if not any(matches):
                continue
            dedicated = all(matches)
            # Worlds can also appear under a multisport umbrella listing.
            if "category_id" in params and not dedicated:
                continue
            region = text(event.get("event_region_name"))
            if "region_id" in params and region and region.casefold() != "europe":
                continue
            event_id = read_id(event.get("event_id"), "event ID")
            events.setdefault(event_id, (event, dedicated))
    return sorted(
        events.values(),
        key=lambda item: (text(item[0].get("event_date")), item[0]["event_id"]),
    )


def aquathlon_course(program: dict) -> bool | None:
    legs = [
        text(leg.get("segment")).casefold()
        for leg in program.get("prog_distances") or []
    ]
    if not legs:
        legs = [
            text(header.get("name")).casefold()
            for header in program.get("headers") or []
            if not re.fullmatch(r"t\d+", text(header.get("segment")), re.IGNORECASE)
        ]
    return set(legs) == {"swim", "run"} if legs else None


@dataclass(frozen=True)
class Program:
    event_id: int
    id: int
    name: str
    check_course: bool


def discover_programs(api: WorldTriathlonAPI, year: int) -> list[Program]:
    programs = []
    for event, dedicated in discover_events(api, year):
        event_id = event["event_id"]
        title = text(event.get("event_title")) or f"Event {event_id}"
        progress(f"Checking age-group programs: {title} ({event_id})…")
        seen = set()
        for row in api.listing(f"events/{event_id}/programs"):
            name = text(row.get("prog_name"))
            if row.get("is_race") is not True or row.get("team") is True:
                continue
            if not AGE_GROUP.search(name) or TEAM_OR_RELAY.search(name):
                continue
            program_id = read_id(row.get("prog_id"), f"program ID for event {event_id}")
            if program_id in seen:
                continue
            seen.add(program_id)
            if dedicated or AQUATHLON.search(name):
                aquathlon = True
            elif OTHER_SPORT.search(name):
                aquathlon = False
            else:
                aquathlon = aquathlon_course(row)
            if aquathlon is not False:
                programs.append(
                    Program(event_id, program_id, name, check_course=aquathlon is None)
                )
    return programs


def fetch_results(api: WorldTriathlonAPI, year: int, output: Path) -> None:
    progress(f"Discovering World Triathlon aquathlon events for {year}…")
    programs = discover_programs(api, year)
    progress(f"Fetching {len(programs)} candidate programs for {year}…")
    output.parent.mkdir(parents=True, exist_ok=True)
    temp_path = None
    written = 0
    events = set()
    try:
        with NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=output.parent,
            prefix=f".{output.name}.",
            delete=False,
        ) as temp:
            temp_path = Path(temp.name)
            for index, program in enumerate(programs, 1):
                path = f"events/{program.event_id}/programs/{program.id}/results"
                progress(
                    f"[{index}/{len(programs)}] Event {program.event_id}, program {program.id}: {program.name}…"
                )
                data = api.request(path)["data"]
                if (
                    not isinstance(data, dict)
                    or data.get("event_id") != program.event_id
                    or data.get("prog_id") != program.id
                    or not isinstance(data.get("results"), list)
                ):
                    raise FetchError(
                        f"{path}: expected results for the requested program"
                    )
                if program.check_course and aquathlon_course(data) is not True:
                    progress(
                        f"  Skipping program {program.id}: aquathlon discipline not confirmed."
                    )
                    continue
                temp.write(
                    json.dumps(
                        data, ensure_ascii=False, separators=(",", ":"), allow_nan=False
                    )
                    + "\n"
                )
                written += 1
                events.add(program.event_id)
        temp_path.replace(output)
    finally:
        if temp_path is not None:
            temp_path.unlink(missing_ok=True)
    progress(f"Wrote {output}: {len(events)} events, {written} programs.")


def parse_year(value: str) -> int:
    if not re.fullmatch(r"[1-9][0-9]{3}", value):
        raise argparse.ArgumentTypeError("enter a four-digit year (YYYY)")
    return int(value)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "years",
        type=parse_year,
        nargs="*",
        default=[DEFAULT_YEAR],
        metavar="YEAR",
        help=f"one or more race years (default: {DEFAULT_YEAR})",
    )
    args = parser.parse_args()
    key = os.environ.get("WORLD_TRIATHLON_API_KEY") or os.environ.get("API_KEY")
    if not key:
        parser.error(
            "set WORLD_TRIATHLON_API_KEY (or API_KEY) to your World Triathlon API key"
        )
    api = WorldTriathlonAPI(key)
    exit_code = 0
    for year in dict.fromkeys(args.years):
        try:
            fetch_results(api, year, RESULTS_DIR / f"aquathlon-{year}.jsonl")
        except (FetchError, OSError, ValueError) as error:
            progress(f"Could not update {year} results: {error}")
            exit_code = 1
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
