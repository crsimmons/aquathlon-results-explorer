#!/usr/bin/env bash
# List World Triathlon aquathlon events with individual age-group results.
set -euo pipefail

key=${WORLD_TRIATHLON_API_KEY:-${API_KEY:?Set WORLD_TRIATHLON_API_KEY or API_KEY}}

api() {
  curl -fsS -H "apikey: $key" "https://api.triathlon.org/v1/$1"
}

# Older listings can return null instead of an empty list.
jq_response='
  def api_data:
    if .status == "error" or .success == false then error("World Triathlon reported an API error")
    elif has("data") then .data
    else error("Expected a data field in the API response")
    end;
  def records:
    api_data | if . == null then []
               elif type == "array" then .
               else error("Expected a list in the API response")
               end;
'
query='events?specification_id=353&start_date=1900-01-01&end_date=2099-12-31'
for ((page=1; ; page++)); do
  events=$(api "$query&page=$page")
  last_page=$(jq -er '(.last_page // 1) | select(type == "number" and . >= 1 and . == floor)' <<< "$events")
  rows=$(jq -r "$jq_response"'
    def aquathlon: .cat_id == 353 or .cat_parent_id == 353;
    records[] | [ .event_id,
      (any(.event_specifications[]?; aquathlon) and all(.event_specifications[]?; aquathlon)),
      .event_title ] | @tsv
  ' <<< "$events")

  while IFS=$'\t' read -r event_id dedicated title; do
    [[ -n "$event_id" ]] || continue
    programs=$(api "events/$event_id/programs" | jq -r "$jq_response"'
      records[] | select(.is_race == true and .team != true)
      | select((.prog_name // "") | test("\\b(AG|age[ -]group)\\b"; "i")
                                and (test("\\b(relay|teams?)\\b"; "i") | not))
      | .prog_id
    ')
    while IFS= read -r program_id; do
      [[ -n "$program_id" ]] || continue
      result=$(api "events/$event_id/programs/$program_id/results")
      matches=$(jq -r --argjson dedicated "$dedicated" "$jq_response"'
        def aquathlon_course:
          [ .prog_distances[]?.segment ] as $distances
          | (if ($distances | length) > 0 then $distances
             else [ .headers[]? | select((.segment // "") | test("^leg[0-9]+$")) | .name ]
             end)
          | (map((. // "") | ascii_downcase) | unique) == ["run", "swim"];
        api_data
        | if . == null then false
          elif type != "object" then error("Expected a program object")
          elif .results == null then false
          elif (.results | type) != "array" then error("Expected a results array")
          else (.results | length > 0) and (
            $dedicated or (
              (.prog_name // "") as $name
              | if $name | test("\\baquathlon\\b"; "i") then true
                elif $name | test("\\b(triathlon|duathlon|aqua[ -]?bike|swim[ -]?run)\\b"; "i") then false
                else aquathlon_course
                end))
          end
      ' <<< "$result")
      if [[ "$matches" == true ]]; then
        printf '%s\n' "$title"
        break
      fi
    done <<< "$programs"
  done <<< "$rows"

  (( page < last_page )) || break
done
