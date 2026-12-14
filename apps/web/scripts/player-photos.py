"""Build ESPN -> Premier League photo IDs from an ESPN player export.

Pipe p.id|p.name|t.name|t.league_id from players p join teams t on
p.team_id=t.id into this script. Redirect stdout to src/lib/pl-photos.json.
"""
import json
import sys
import unicodedata
import urllib.request
from collections import defaultdict

with urllib.request.urlopen("https://fantasy.premierleague.com/api/bootstrap-static/", timeout=30) as response:
    feed = json.load(response)

aliases = {
    "AFC Bournemouth": "Bournemouth", "Brighton & Hove Albion": "Brighton",
    "Leeds United": "Leeds", "Manchester City": "Man City", "Manchester United": "Man Utd",
    "Newcastle United": "Newcastle", "Nottingham Forest": "Nott'm Forest",
    "Tottenham Hotspur": "Spurs",
}

def normalize(name):
    return "".join(c for c in unicodedata.normalize("NFD", name.casefold()) if c.isalnum())

teams = {t["id"]: t["name"] for t in feed["teams"]}
index = defaultdict(set)
for p in feed["elements"]:
    first, last = p["first_name"].split(), p["second_name"].split()
    photo = p["photo"].split(".")[0]
    if not first or not last or not photo.isdigit():
        continue
    for name in (" ".join(first + last), first[0] + " " + last[-1],
                 first[0] + " " + last[0], p["web_name"]):
        index[teams[p["team"]], normalize(name)].add(photo)

photos = {}
for line in sys.stdin:
    pid, name, team, league = line.strip().split("|")
    candidates = index[aliases.get(team, team), normalize(name)]
    if league == "eng.1" and pid.isdigit() and len(candidates) == 1:
        photos[pid] = next(iter(candidates))
if not photos:
    sys.exit("No matching players")
print(json.dumps(photos, indent=2, sort_keys=True))
