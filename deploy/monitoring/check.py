"""One bounded snapshot for both Caddy and Prometheus. Never publish response bodies."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import re
import subprocess
import time

ROOT = Path(os.environ.get("STATE_DIRECTORY", "."))
PROXY = os.environ["ESPN_PROXY_URL"]
SITE = "https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard"
CORE = "https://sports.core.api.espn.com/v2/sports/soccer/leagues/eng.1"
ENVS = {"production": (18080, 8453), "staging": (18081, 8454)}
PRIORITY = {"eng.1", "esp.1", "ita.1", "idn.1", "uefa.champions"}


def fetch(url, proxy=""):
    result = subprocess.run(
        ["curl", "-sS", "--max-time", "7", "--max-filesize", "8388608",
         "--proxy", proxy, "-w", "%{http_code}", url],
        capture_output=True, timeout=9, check=True)
    return int(result.stdout[-3:]), result.stdout[:-3]


def check(spec):
    label, url, validate, proxy = spec
    start = time.monotonic()
    code, ok = 0, False
    try:
        code, body = fetch(url, proxy)
        ok = validate(code, body)
    except (ValueError, KeyError, TypeError, IndexError, OSError, subprocess.SubprocessError):
        pass
    return label, (bool(ok), code, time.monotonic() - start)


def valid_json(test):
    return lambda code, data: code == 200 and test(json.loads(data))


def fresh(_, body):
    stamps = dict(re.findall(r'^rondo_ingestion_last_success_timestamp_seconds\{league="([^"]+)"\} (\d+)', body.decode(), re.M))
    return all(time.time() - int(stamps.get(key, 0)) < 2100 for key in PRIORITY)


def checks():
    for env, (port, web) in ENVS.items():
        base = f"http://127.0.0.1:{port}"
        yield (env, "web", "local"), f"http://127.0.0.1:{web}/matches", lambda c, b: c == 200 and b"<html" in b, ""
        yield (env, "fixtures", "local"), base + "/api/v1/matches", valid_json(lambda x: isinstance(x["matches"], list)), ""
        # A representative player profile checks the app path as well as the upstream.
        yield (env, "player_profile", "local"), base + "/api/v1/players/238262", valid_json(
            lambda x: x.get("minutes", 0) > 0 and bool(x.get("per90"))), ""
        for db in ("postgres", "redis"):
            yield (env, db, "local"), base + "/readyz", lambda c, b, db=db: json.loads(b)[db] == "ok", ""
        yield (env, "sync", "local"), base + "/metrics", fresh, ""
    for route, proxy in (("direct", ""), ("proxy", PROXY)):
        yield ("shared", "espn_scores", route), SITE, valid_json(lambda x: x["leagues"][0]["season"]["year"]), proxy
        yield ("shared", "espn_stats", route), CORE, valid_json(lambda x: x["season"]["year"]), proxy
    yield ("staging", "ai_catalog", "direct"), "https://opencode.ai/inference/go/v1/models", valid_json(
        lambda x: any(m["id"] == "deepseek-v4.1-flash" for m in x["data"])), ""
    if os.environ.get("WAHA_BASE_URL"):
        # A challenge confirms HTTP reachability only, not WhatsApp delivery.
        yield ("production", "waha_http", "direct"), os.environ["WAHA_BASE_URL"].rstrip("/") + "/health", lambda c, b: c in (200, 401), ""


def ai_status(env, now):
    try:
        code, body = fetch(f"http://127.0.0.1:{ENVS[env][0]}/metrics")
        if code != 200:
            return "unknown"
        values = dict(re.findall(r'^scoreboard_ai_(\w+) (\d+)$', body.decode(), re.M))
        if "enabled" not in values:
            # Production before the metrics release has no LLM configured.
            return "off" if env == "production" else "unknown"
        if values["enabled"] == "0":
            return "off"
        success = int(values["last_success_timestamp_seconds"])
        failure = int(values["last_failure_timestamp_seconds"])
        if now - max(success, failure) > 3600:
            return "unknown"
        return "ok" if success > failure else "degraded"
    except (KeyError, ValueError, OSError, subprocess.SubprocessError):
        return "unknown"


def summary(env, results, now):
    def local(name):
        return results[env, name, "local"][0]

    def source(name, route):
        return results["shared", name, route][0]

    api = local("fixtures") and local("postgres")
    scores = source("espn_scores", "proxy")
    stats = source("espn_stats", "direct")
    return {"checked": now, "services": {
        "AI analysis": ai_status(env, now),
        "Website": "ok" if local("web") else "down",
        "Match schedules": "down" if not api else "ok" if local("redis") else "degraded",
        "Live scores": "down" if not api else "ok" if scores and local("sync") else "degraded",
        "Player statistics": "down" if not api else "ok" if stats and scores and local("player_profile") else "degraded",
    }}


def save(name, text):
    temp = ROOT / (name + ".tmp")
    temp.write_text(text)
    temp.replace(ROOT / name)


def main():
    with ThreadPoolExecutor(max_workers=12) as pool:
        results = dict(pool.map(check, checks()))
    now = int(time.time())
    history = ROOT / "last-success.json"
    last = json.loads(history.read_text()) if history.exists() else {}
    metrics = [f"scoreboard_snapshot_timestamp_seconds {now}"]
    for (env, service, route), (ok, code, elapsed) in results.items():
        labels = f'environment="{env}",service="{service}",route="{route}"'
        if ok:
            last[labels] = now
        if labels in last:
            metrics.append(f"scoreboard_probe_last_success_timestamp_seconds{{{labels}}} {last[labels]}")
        for key, value in (("success", int(ok)), ("http_code", code), ("duration_seconds", round(elapsed, 3))):
            metrics.append(f"scoreboard_probe_{key}{{{labels}}} {value}")
    save("last-success.json", json.dumps(last))
    save("metrics.txt", "\n".join(metrics) + "\n")
    for env in ENVS:
        save(env + ".json", json.dumps(summary(env, results, now)))


if __name__ == "__main__":
    main()
