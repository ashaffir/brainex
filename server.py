import hashlib
import json
import os
import re
import sqlite3
from contextlib import closing
from datetime import date, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

DATABASE = os.environ.get("BRAINEX_DATABASE", "/data/brainex.sqlite3")
ORIGINAL_GAMES = ("gallery", "pattern", "attention", "words", "numbers", "route", "shape")

MEMORY = ("pairs", "backspan", "gallery", "route")
SPEED = ("choice", "attention")
REASONING = ("pattern", "shape", "numbers", "words")
GROUPS = (
    (*MEMORY, "nback", "faces", "missing", "maze"),
    (*SPEED, "watch", "color", "divided", "time", "rule", "builder"),
    (*REASONING, "deduction", "tower", "cashier", "logic"),
)
GAMES = tuple(game for group in GROUPS for game in group)
NEW_ROUNDS = {"nback": 12, "faces": 6, "missing": 8, "maze": 5, "color": 20, "divided": 12,
              "time": 6, "rule": 10, "builder": 8, "tower": 3, "cashier": 10, "logic": 5}


def rotation(day):
    n = day.toordinal()
    return [group[(i + n + j * (n // 8)) % len(group)]
            for i in range(8) for j, group in enumerate(GROUPS)]


def connect():
    db = sqlite3.connect(DATABASE, timeout=10)
    db.row_factory = sqlite3.Row
    return db


def daily_games(day):
    # Preserve assigned plans and pending offline writes across the 0.5 rollout.
    if day <= date(2026, 12, 13):
        start = day.toordinal() * 3
        return [ORIGINAL_GAMES[(start + i) % len(ORIGINAL_GAMES)] for i in range(3)]
    n = day.toordinal()
    if day >= date(2026, 12, 15):
        attention = (*SPEED, "watch")
        reasoning = (*REASONING, "deduction")
        return [MEMORY[n % len(MEMORY)], attention[n % len(attention)], reasoning[n % len(reasoning)]]
    return [MEMORY[n % len(MEMORY)], SPEED[(n // 2) % len(SPEED)],
            REASONING[(n + n // 4) % len(REASONING)]]



def record(row):
    result = {key: row[key] for key in ("id", "time", "score", "total", "medianMs")
              if row[key] is not None}
    if "recallMode" in row.keys() and row["recallMode"]:
        result["recallMode"] = row["recallMode"]
    if "nextLevel" in row.keys() and row["nextLevel"] is not None:
        result["nextLevel"] = row["nextLevel"]
    if "watchLevels" in row.keys() and row["watchLevels"]:
        result["watchLevels"] = json.loads(row["watchLevels"])
    return result


def summary(db, player, game, today):
    where = "player=?" + (" AND id=?" if game else "")
    args = (player, game) if game else (player,)
    totals = dict(db.execute(f"""
        SELECT count(*) AS count, coalesce(sum(score),0) AS correct,
        coalesce(sum(coalesce(total,5)),0) AS attempts,
        max(round(100.0*score/nullif(coalesce(total,5),0))) AS best
        FROM results WHERE {where}""", args).fetchone())
    recent = [record(row) for row in db.execute(
        f"""SELECT *, (SELECT nextLevel FROM training WHERE player=results.player AND entry=results.entry) AS nextLevel,
        CASE WHEN id='watch' THEN (SELECT levels FROM training WHERE player=results.player AND entry=results.entry) END AS watchLevels,
        CASE WHEN id='pairs' THEN (
            SELECT CASE WHEN p.source IS NULL THEN 'Immediate' ELSE 'Delayed' END
            FROM pair_sessions p WHERE p.player=results.player AND p.entry=results.entry
        ) END AS recallMode FROM results WHERE {where} ORDER BY time DESC,rowid DESC LIMIT 12""", args)]
    expected = today
    streak = 0
    for row in db.execute(f"SELECT DISTINCT local_day(time) AS day FROM results WHERE {where} ORDER BY day DESC", args):
        day = date.fromisoformat(row["day"])
        if day > today:
            continue
        if not streak and day == today - timedelta(days=1):
            expected = day
        if day != expected:
            break
        streak += 1
        expected -= timedelta(days=1)
    previous = None
    if game and recent:
        # Older five-round results used a different scoring format.
        previous = db.execute("""
            SELECT * FROM results WHERE player=? AND id=? AND (total IS NULL)=?
            AND coalesce(total,5)>0 AND rowid != (
                SELECT rowid FROM results WHERE player=? AND id=?
                ORDER BY time DESC,rowid DESC LIMIT 1
            ) ORDER BY time DESC,rowid DESC LIMIT 1""",
            (player, game, "total" not in recent[0], player, game)).fetchone()
    return dict(totals, recent=recent, streak=streak, previous=record(previous) if previous else None)


def state(db, player, zone):
    today = datetime.now(zone).date()
    db.create_function("local_day", 1, lambda ms: datetime.fromtimestamp(ms/1000, zone).date().isoformat())
    dashboard = {game: summary(db, player, game, today) for game in ("", *GAMES)}
    done = [r[0] for r in db.execute("SELECT id FROM results WHERE player=? AND daily=?",
                                      (player, today.isoformat()))]
    count, active = db.execute("""
        SELECT count(*), coalesce(sum(active_ms),0) FROM daily_play WHERE player=? AND day=?
        """, (player, today.isoformat())).fetchone()
    oldest = db.execute("""
        SELECT p.entry,p.deck,r.time FROM pair_sessions p JOIN results r
        ON r.player=p.player AND r.entry=p.entry
        WHERE p.player=? AND p.source IS NULL
        AND NOT EXISTS (SELECT 1 FROM pair_sessions review WHERE review.player=p.player AND review.source=p.entry)
        ORDER BY r.time,p.entry LIMIT 1""", (player,)).fetchone()
    wait = max(0, oldest["time"] + 86400000 - int(datetime.now().timestamp()*1000)) if oldest else None
    due = oldest if wait == 0 else None
    recall = {"entry": due["entry"], "deck": json.loads(due["deck"]), "time": due["time"]} if due else None
    benchmark = db.execute("SELECT band,score,time FROM fluency WHERE player=? ORDER BY time DESC,rowid DESC LIMIT 1",
                           (player,)).fetchone()
    return {"rotation": rotation(today), "played": count, "activeMs": active,
            "benchmark": dict(benchmark) if benchmark else None, "recallWaitMs": wait, "recall": recall, "dashboard": dashboard, "day": today.isoformat(), "plan": daily_games(today), "done": done}


AGE_BANDS = ("Under 20", "20–29", "30–39", "40–49", "50–59", "60–69", "70–79", "80+")
SEXES = ("Male", "Female", "Intersex")


def update_profile(db, player, data):
    if data is None:
        db.execute("DELETE FROM profiles WHERE player=?", (player,))
    elif isinstance(data, dict) and data.get("ageBand") in AGE_BANDS and data.get("sex") in SEXES:
        db.execute("""INSERT INTO profiles(player,ageBand,sex) VALUES(?,?,?)
            ON CONFLICT(player) DO UPDATE SET ageBand=excluded.ageBand, sex=excluded.sex""",
            (player, data["ageBand"], data["sex"]))
    else:
        raise ValueError()


def comparison(db, player, game):
    if game and game not in GAMES:
        raise ValueError()
    result = {"history": [], "byLevel": {}, "timeline": []}
    if not game:
        return result
    source = """ FROM results r LEFT JOIN pair_sessions p ON r.entry=p.entry AND r.player=p.player
                 LEFT JOIN training t ON t.entry=r.entry AND t.player=r.player
                 LEFT JOIN pattern_versions pv ON pv.entry=r.entry AND pv.player=r.player """
    latest = db.execute("SELECT r.total IS NULL AS legacy,p.source IS NOT NULL AS delayed,t.entry IS NOT NULL AS adaptive,coalesce(pv.version,1) AS version"
                        + source + "WHERE r.player=? AND r.id=? ORDER BY r.time DESC,r.rowid DESC LIMIT 1",
                        (player, game)).fetchone()
    if latest is None:
        return result
    match = " WHERE r.player=? AND r.id=? AND (r.total IS NULL)=? AND (p.source IS NOT NULL)=? AND (t.entry IS NOT NULL)=? AND coalesce(pv.version,1)=?"
    args = (player, game, latest["legacy"], latest["delayed"], latest["adaptive"], latest["version"])
    order = " ORDER BY r.time DESC,r.rowid DESC LIMIT 8"
    fields = """r.time, round(100.0*r.score/nullif(coalesce(r.total,5),0),1) AS accuracy,
                r.medianMs AS speed, r.score AS correct, coalesce(r.total,5) AS attempts, t.levels"""
    for row in db.execute("SELECT "+fields+source+match+" ORDER BY r.time DESC,r.rowid DESC LIMIT 60", args):
        point = dict(row)
        raw = point.pop("levels")
        if raw:
            levels = json.loads(raw)
            attempts = sum(v["attempts"] for v in levels)
            point["level"] = round(sum(i*v["attempts"] for i,v in enumerate(levels,1))/attempts,2) if attempts else None
        result["timeline"].append(dict(point,bins=levels if raw else None))
        if len(result["history"]) < 8:
            result["history"].insert(0,point)
    result["timeline"].reverse()
    if latest["adaptive"]:
        for i in range(4):
            path = f"$[{i}]"
            sql = "SELECT r.time, json_extract(t.levels,?) AS bin"+source+match+" AND json_extract(t.levels,?)>0"+order
            rows = db.execute(sql, (path,*args,path+".attempts"))
            points = []
            for row in rows:
                v = json.loads(row["bin"])
                points.append({"time": row["time"], "accuracy": round(100*v["correct"]/v["attempts"],1),
                               "speed": v.get("speed"), "attempts": v["attempts"], "correct": v["correct"]})
            result["byLevel"][i+1] = points[::-1]
    return result


def save_training(db, player, key, item):
    levels, next_level = item["levels"], item["nextLevel"]
    if type(next_level) is not int or not 1 <= next_level <= 4 or not isinstance(levels,list) or len(levels) != 4:
        raise ValueError()
    for v in levels:
        if (not isinstance(v,dict) or any(type(v.get(k)) is not int for k in ("correct","attempts"))
                or not 0 <= v["correct"] <= v["attempts"] <= item["total"]):
            raise ValueError()
        if item["id"] == "watch":
            targets, hits = v.get("targets"), v.get("hits")
            if (type(targets) is not int or type(hits) is not int
                    or not 0 <= hits <= targets <= v["attempts"]
                    or not 0 <= v["correct"] - hits <= v["attempts"] - targets):
                raise ValueError()
        speed = v.get("speed")
        if speed is not None and (type(speed) is not int or not 0 <= speed < 2**53 or not v["correct"]):
            raise ValueError()
    if sum(v["correct"] for v in levels) != item["score"] or sum(v["attempts"] for v in levels) != item["total"]:
        raise ValueError()
    if item["id"] == "watch" and sum(v["targets"] for v in levels) != 12:
        raise ValueError()
    db.execute("INSERT INTO training VALUES(?,?,?,?)", (player,key,next_level,json.dumps(levels)))


def save(db, player, item, importing):
    if not isinstance(item, dict):
        raise ValueError()
    game = item["id"]
    score, total, stamp = item["score"], item.get("total", 5), item["time"]
    median = item.get("medianMs")
    if (game not in GAMES or any(type(n) is not int for n in (score, total, stamp))
            or not 0 <= score <= total <= 1000000 or not 0 <= stamp < 32503680000000
            or (median is not None and (type(median) is not int or not 0 <= median < 2**53))):
        raise ValueError()
    day = item.get("daily")
    active = item.get("activeMs")
    if day is not None and (importing or day != date.fromisoformat(day).isoformat()):
        raise ValueError()
    if active is not None:
        if day is None or type(active) is not int or not 0 <= active <= 86400000 or "levels" not in item:
            raise ValueError()
    elif day is not None and game not in daily_games(date.fromisoformat(day)):
        raise ValueError()
    if importing:
        index = item["index"]
        if type(index) is not int or index < 0:
            raise ValueError()
        fields = [index, game, score, item.get("total"), stamp, median]
        key = "import-" + hashlib.sha256(json.dumps(fields).encode()).hexdigest()
    else:
        key = item["key"]
        if not re.fullmatch(r"[0-9a-f]{32}", key):
            raise ValueError()
    # Legacy daily results are unique per game. Timed rotations can repeat.
    legacy_day = day if active is None else None
    inserted = db.execute("""INSERT INTO results(player,entry,id,score,total,time,medianMs,daily)
                  VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING""",
               (player, key, game, score, item.get("total"), stamp, median, legacy_day))
    if inserted.rowcount and active is not None:
        db.execute("INSERT INTO daily_play VALUES(?,?,?,?)", (player,key,day,active))
    adaptive = "levels" in item or "nextLevel" in item
    if game in NEW_ROUNDS and (not adaptive or total != NEW_ROUNDS[game]):
        raise ValueError()
    if game in ("watch", "deduction") and (not adaptive or total != (60 if game == "watch" else 10)):
        raise ValueError()
    if inserted.rowcount and adaptive:
        save_training(db, player, key, item)
    if inserted.rowcount and "patternVersion" in item:
        if game != "pattern" or not adaptive or type(item["patternVersion"]) is not int or item["patternVersion"] != 2:
            raise ValueError()
        db.execute("INSERT INTO pattern_versions(player,entry,version) VALUES(?,?,?)", (player,key,2))
    if game == "pairs" and inserted.rowcount:
        source = item.get("source")
        deck = item["deck"]
        valid_sizes = range(3, 7) if adaptive else (4,)
        if (not isinstance(deck, list) or len(deck) not in valid_sizes
                or any(type(i) is not int or not 0 <= i < 256 for i in deck)
                or len({i // 16 for i in deck}) != len(deck) or len({i % 16 for i in deck}) != len(deck)):
            raise ValueError()
        if adaptive and (len(deck) != total or item["levels"][len(deck)-3]["attempts"] != total):
            raise ValueError()
        if source is not None:
            if not isinstance(source, str) or not re.fullmatch(r"[0-9a-f]{32}", source):
                raise ValueError()
            prior = db.execute("""SELECT p.deck,r.time FROM pair_sessions p JOIN results r
                ON r.player=p.player AND r.entry=p.entry WHERE p.player=? AND p.entry=? AND p.source IS NULL""",
                (player, source)).fetchone()
            if not prior or json.loads(prior["deck"]) != deck or stamp - prior["time"] < 86400000:
                raise ValueError()
        db.execute("INSERT INTO pair_sessions(player,entry,source,deck) VALUES(?,?,?,?)",
                   (player, key, source, json.dumps(deck)))



class Handler(BaseHTTPRequestHandler):
    def reply(self, code, value):
        body = json.dumps(value).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def handle_api(self):
        url = urlsplit(self.path)
        if self.command == "GET" and url.path == "/api/health":
            with closing(connect()) as db:
                db.execute("SELECT 1 FROM results LIMIT 1").fetchone()
            return self.reply(200, {"ok": True})
        auth = self.headers.get("Authorization", "")
        if not re.fullmatch(r"Bearer [0-9a-f]{64}", auth):
            return self.reply(401, {"error": "Missing player identity"})
        player = hashlib.sha256(auth.encode()).hexdigest()
        try:
            with closing(connect()) as db, db:
                if self.command == "GET" and url.path == "/api/state":
                    zone = ZoneInfo(parse_qs(url.query).get("zone", ["UTC"])[0])
                    db.execute("BEGIN")
                    result = state(db, player, zone)
                elif self.command == "GET" and url.path == "/api/comparison":
                    db.execute("BEGIN")
                    result = comparison(db, player, parse_qs(url.query).get("game", [""])[0])
                elif self.command == "POST" and url.path in ("/api/results", "/api/import", "/api/profile", "/api/fluency"):
                    size = int(self.headers.get("Content-Length", "0"))
                    if not 0 < size <= 131072:
                        return self.reply(413, {"error": "Invalid request size"})
                    data = json.loads(self.rfile.read(size))
                    if url.path == "/api/fluency":
                        if (not isinstance(data,dict) or data.get("band") not in ("50–54","55–59")
                                or type(data.get("score")) is not int or not 0 <= data["score"] <= 999
                                or not re.fullmatch(r"[0-9a-f]{32}",data.get("key",""))):
                            raise ValueError()
                        db.execute("""INSERT INTO fluency(player,entry,band,score,time) VALUES(?,?,?,?,?)
                                      ON CONFLICT(player,entry) DO NOTHING""",
                                   (player,data["key"],data["band"],data["score"],int(datetime.now().timestamp()*1000)))
                    elif url.path == "/api/profile":
                        update_profile(db, player, data)
                    else:
                        importing = url.path == "/api/import"
                        batch = data if importing else [data]
                        if not isinstance(batch, list) or not 1 <= len(batch) <= 200:
                            raise ValueError()
                        for item in batch:
                            save(db, player, item, importing)
                    result = {"saved": True}
                else:
                    return self.reply(404, {"error": "Unknown endpoint"})
            self.reply(200, result)
        except (ValueError, KeyError, TypeError, ZoneInfoNotFoundError):
            self.reply(400, {"error": "Invalid request"})
        except sqlite3.Error:
            self.reply(503, {"error": "Result storage unavailable"})

    do_GET = do_POST = handle_api


if __name__ == "__main__":
    with closing(connect()) as db, db:
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript("""
            CREATE TABLE IF NOT EXISTS results (
                player TEXT NOT NULL, entry TEXT NOT NULL, id TEXT NOT NULL,
                score INTEGER NOT NULL, total INTEGER, time INTEGER NOT NULL,
                medianMs INTEGER, daily TEXT,
                PRIMARY KEY(player,entry), UNIQUE(player,daily,id)
            );
            CREATE TABLE IF NOT EXISTS daily_play (
                player TEXT NOT NULL, entry TEXT NOT NULL, day TEXT NOT NULL, active_ms INTEGER NOT NULL,
                PRIMARY KEY(player,entry)
            );
            CREATE INDEX IF NOT EXISTS play_day ON daily_play(player,day);
            CREATE TABLE IF NOT EXISTS fluency (
                player TEXT NOT NULL, entry TEXT NOT NULL, band TEXT NOT NULL, score INTEGER NOT NULL,
                time INTEGER NOT NULL, PRIMARY KEY(player,entry)
            );
            CREATE TABLE IF NOT EXISTS pattern_versions (
                player TEXT NOT NULL, entry TEXT NOT NULL, version INTEGER NOT NULL, PRIMARY KEY(player,entry)
            );
            CREATE TABLE IF NOT EXISTS training (
                player TEXT NOT NULL, entry TEXT NOT NULL, nextLevel INTEGER NOT NULL,
                levels TEXT NOT NULL, PRIMARY KEY(player,entry)
            );
            CREATE TABLE IF NOT EXISTS profiles (
                player TEXT PRIMARY KEY, ageBand TEXT NOT NULL, sex TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS pair_sessions (
                player TEXT NOT NULL, entry TEXT NOT NULL, source TEXT, deck TEXT NOT NULL,
                PRIMARY KEY(player,entry)
            );
            CREATE INDEX IF NOT EXISTS pair_source ON pair_sessions(player,source);
            CREATE INDEX IF NOT EXISTS recent ON results(player,time);
            CREATE INDEX IF NOT EXISTS game_recent ON results(player,id,time);
        """)
    ThreadingHTTPServer(("0.0.0.0", 8000), Handler).serve_forever()
