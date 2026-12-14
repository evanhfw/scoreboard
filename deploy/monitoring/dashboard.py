"""Render with python3 dashboard.py > scoreboard.json in the Grafana provisioning directory."""
import json

source = {"type": "prometheus", "uid": "prometheus"}
panels = []
env = 'environment=~"$environment"'
probe = 'scoreboard_probe_success'
shared = 'environment="shared"'
active = 'service="espn_scores",route="proxy"'
stats = 'service="espn_stats",route="direct"'
route = '{{service}} / {{route}}'


def panel(title, pos, expr, legend, kind="stat", unit="none", desc=""):
    x, y, w, h = pos
    chart = kind == "timeseries"
    binary = not chart and unit == "none"
    defaults = {"unit": unit, "color": {"mode": "palette-classic" if chart else "thresholds"},
                "thresholds": {"mode": "absolute", "steps": [
                    {"color": "red" if binary else "green", "value": None},
                    {"color": "green" if binary else "red", "value": 1 if binary else 180}]}}
    if binary:
        defaults["mappings"] = [{"type": "value", "options": {
            "0": {"text": "DOWN", "color": "red"}, "1": {"text": "UP", "color": "green"}}}]
    options = {"legend": {"displayMode": "table", "placement": "bottom", "calcs": ["lastNotNull"]},
               "tooltip": {"mode": "multi"}} if chart else {
        "reduceOptions": {"calcs": ["lastNotNull"]}, "colorMode": "background", "graphMode": "none",
        "textMode": "value_and_name", "orientation": "auto"}
    panels.append({"id": len(panels)+1, "type": kind, "title": title, "description": desc,
                   "datasource": source, "gridPos": dict(x=x,y=y,w=w,h=h),
                   "targets": [{"refId":"A","expr":expr,"legendFormat":legend,"instant":not chart,"range":chart}],
                   "fieldConfig": {"defaults":defaults,"overrides":[]}, "options":options})


panel("API reachability", (0,0,8,4), 'up{job="scoreboard",'+env+'}', '{{environment}}')
panel("Probe endpoint", (8,0,8,4), 'up{job="scoreboard-probes"}', 'Collector')
panel("Age of last check", (16,0,8,4), 'time() - scoreboard_snapshot_timestamp_seconds','Snapshot',unit='s')
panel("Application checks", (0,4,24,7), probe+'{'+env+',route="local"}','{{environment}} / {{service}}',
      desc="Player profile checks minutes and per-90 availability for Declan Rice. Sync checks the five priority competitions.")
panel("ESPN · active routes", (0,11,12,5),probe+'{'+active+'} or '+probe+'{'+stats+'}',route)
panel("ESPN · comparison only", (12,11,12,5),probe+'{'+shared+'} unless ('+probe+'{'+active+'} or '+probe+'{'+stats+'})',route,
      desc="Failure on an unused route does not mean an outage.")
panel("External service reachability", (0,16,24,4),probe+'{'+env+',service=~"ai_catalog|waha_http"}','{{environment}} / {{service}}',
      desc="Model catalog and WhatsApp HTTP connectivity only. No paid inference or messages sent.")
panel("ESPN · HTTP status", (0,20,12,8),'scoreboard_probe_http_code{'+shared+'}',route,'timeseries',desc="0 means transport failure. A 200 with invalid data fails the corresponding check.")
panel("ESPN · response time", (12,20,12,8),'scoreboard_probe_duration_seconds{'+shared+'}',route,'timeseries','s')
panel("Time since last league sync · priority leagues",(0,28,12,9),'time() - rondo_ingestion_last_success_timestamp_seconds{'+env+',league=~"eng.1|ita.1|esp.1|idn.1|uefa.champions"}','{{environment}} / {{league}}','timeseries','s')
panel("Failed polls · 15 min", (12,28,12,9),'sum by(environment) (increase(rondo_ingestion_polls_total{'+env+',status="error"}[15m]))','{{environment}}','timeseries')
panel("Failed database writes · 15 min",(0,37,12,7),'increase(rondo_db_failed_writes_total{'+env+'}[15m])','{{environment}}','timeseries')
panel("Dropped live events · 15 min",(12,37,12,7),'increase(rondo_sse_dropped_messages_total{'+env+'}[15m])','{{environment}}','timeseries')
panel("Time since last successful check", (0,44,24,8),'time() - scoreboard_probe_last_success_timestamp_seconds{environment=~"${environment:regex}|shared"}','{{environment}} / {{service}} / {{route}}','timeseries','s',desc="Routes without a successful observation have no series.")
panel("AI provider calls · 1 hour", (0,52,12,8),'sum by(environment,result) (increase(scoreboard_ai_requests_total{'+env+'}[1h]))','{{environment}} / {{result}}','timeseries',desc="Live provider calls including streaming. Cache hits excluded.")
panel("Time since last AI success", (12,52,12,8),'time() - (scoreboard_ai_last_success_timestamp_seconds{'+env+'} > 0)','{{environment}}','timeseries','s',desc="No series until a successful response since API start.")
panel("AI configuration", (0,60,12,4),'scoreboard_ai_enabled{'+env+'}','{{environment}}')
panel("Time since last AI failure", (12,60,12,6),'time() - (scoreboard_ai_last_failure_timestamp_seconds{'+env+'} > 0)','{{environment}}','timeseries','s')
print(json.dumps({"uid":"scoreboard-health","title":"Scoreboard · Service health","schemaVersion":39,
 "tags":["scoreboard","operations"],"refresh":"30s","timezone":"browser","time":{"from":"now-6h","to":"now"},
 "templating":{"list":[{"name":"environment","type":"custom","label":"Environment","multi":True,
 "includeAll":True,"allValue":".*","query":"production,staging","current":{"text":"All","value":"$__all"},
 "options":[{"text":v,"value":v} for v in ["production","staging"]]}]},"panels":panels},ensure_ascii=False))
