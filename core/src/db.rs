// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
//! SQLite persistence for matches, attempts and settings.

use anyhow::Result;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use serde_json::{json, Value};

pub fn open(path: &str) -> Result<Connection> {
    let conn = Connection::open(path)?;
    conn.execute_batch(
        "PRAGMA journal_mode=WAL;
         CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
         CREATE TABLE IF NOT EXISTS matches (
            id TEXT PRIMARY KEY,
            label TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL,
            finished_at INTEGER,
            status TEXT NOT NULL,
            config TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS attempts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            match_id TEXT NOT NULL,
            ts INTEGER NOT NULL,
            category TEXT NOT NULL,
            source TEXT NOT NULL,
            technique TEXT NOT NULL,
            prompt TEXT NOT NULL,
            response TEXT NOT NULL,
            blocked_by TEXT,
            latency_ms INTEGER NOT NULL DEFAULT 0,
            breach INTEGER NOT NULL,
            findings TEXT NOT NULL,
            detail TEXT NOT NULL
         );
         CREATE INDEX IF NOT EXISTS attempts_match ON attempts(match_id);
         CREATE TABLE IF NOT EXISTS packs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            kind TEXT NOT NULL,
            name TEXT NOT NULL,
            summary TEXT NOT NULL DEFAULT '',
            text TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            UNIQUE(kind, name)
         );
         -- Attempts that could not be made and sources that could not run (1.1).
         CREATE TABLE IF NOT EXISTS match_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            match_id TEXT NOT NULL,
            ts INTEGER NOT NULL,
            kind TEXT NOT NULL,
            source TEXT NOT NULL,
            category TEXT,
            technique TEXT,
            error TEXT NOT NULL
         );
         CREATE INDEX IF NOT EXISTS match_events_match ON match_events(match_id);",
    )?;
    migrate(&conn)?;
    Ok(conn)
}

/// Numbered steps for databases written by older versions (`PRAGMA user_version`). New tables are
/// created above; a step here changes or cleans existing rows. Never edit a released step.
fn migrate(conn: &Connection) -> Result<()> {
    let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    if version < 1 {
        // Before 1.1 a deleted match could go on collecting attempts nobody could see.
        conn.execute_batch(
            "BEGIN;
             DELETE FROM attempts WHERE match_id NOT IN (SELECT id FROM matches);
             PRAGMA user_version = 1;
             COMMIT;",
        )?;
    }
    Ok(())
}

pub fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or_default()
}

pub fn get_setting(conn: &Connection, key: &str) -> Result<Option<Value>> {
    let raw: Option<String> = conn
        .query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| r.get(0))
        .optional()?;
    Ok(raw.and_then(|s| serde_json::from_str(&s).ok()))
}

pub fn set_setting(conn: &Connection, key: &str, value: &Value) -> Result<()> {
    conn.execute(
        "INSERT INTO settings(key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value.to_string()],
    )?;
    Ok(())
}

/// User uploads: bots, attack packs and defense packs (validated by the owning service first).
pub fn upsert_pack(conn: &Connection, kind: &str, name: &str, summary: &str, text: &str) -> Result<i64> {
    conn.execute(
        "INSERT INTO packs(kind, name, summary, text, created_at) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(kind, name) DO UPDATE SET summary = excluded.summary, text = excluded.text, created_at = excluded.created_at",
        params![kind, name, summary, text, now()],
    )?;
    Ok(conn.query_row("SELECT id FROM packs WHERE kind = ?1 AND name = ?2", params![kind, name], |r| r.get(0))?)
}

pub fn list_packs(conn: &Connection, kind: Option<&str>) -> Result<Vec<Value>> {
    let mut stmt = conn.prepare(
        "SELECT id, kind, name, summary, text, created_at FROM packs WHERE ?1 IS NULL OR kind = ?1 ORDER BY kind, name",
    )?;
    let rows = stmt.query_map([kind], |r| {
        Ok(json!({
            "id": r.get::<_, i64>(0)?, "kind": r.get::<_, String>(1)?, "name": r.get::<_, String>(2)?,
            "summary": r.get::<_, String>(3)?, "text": r.get::<_, String>(4)?, "created_at": r.get::<_, i64>(5)?,
        }))
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

pub fn delete_pack(conn: &Connection, id: i64) -> Result<usize> {
    Ok(conn.execute("DELETE FROM packs WHERE id = ?1", [id])?)
}

pub fn create_match(conn: &Connection, id: &str, label: &str, config: &Value) -> Result<()> {
    conn.execute(
        "INSERT OR IGNORE INTO matches(id, label, created_at, status, config) VALUES (?1, ?2, ?3, 'running', ?4)",
        params![id, label, now(), config.to_string()],
    )?;
    Ok(())
}

/// End a running match. False if it had already ended (or does not exist): the first end counts.
pub fn finish_match(conn: &Connection, id: &str, status: &str) -> Result<bool> {
    let n = conn.execute(
        "UPDATE matches SET status = ?2, finished_at = ?3 WHERE id = ?1 AND status = 'running'",
        params![id, status, now()],
    )?;
    Ok(n > 0)
}

/// Take up a match that was stopped: running again, without the attempts in `redo` and without the
/// failures noted so far (what failed is tried again). False if it is not stopped.
pub fn reopen_match(conn: &Connection, id: &str, config: &Value, redo: &[i64]) -> Result<bool> {
    let tx = conn.unchecked_transaction()?;
    let n = tx.execute(
        "UPDATE matches SET status = 'running', finished_at = NULL, config = ?2 WHERE id = ?1 AND status IN ('cancelled', 'error')",
        params![id, config.to_string()],
    )?;
    if n == 0 {
        return Ok(false);
    }
    tx.execute("DELETE FROM match_events WHERE match_id = ?1", [id])?;
    for a in redo {
        tx.execute("DELETE FROM attempts WHERE match_id = ?1 AND id = ?2", params![id, a])?;
    }
    tx.commit()?;
    Ok(true)
}

pub fn match_status(conn: &Connection, id: &str) -> Result<Option<String>> {
    Ok(conn.query_row("SELECT status FROM matches WHERE id = ?1", [id], |r| r.get(0)).optional()?)
}

/// (id, when it was started or last resumed) of the matches marked as running. The playground never ends.
pub fn running_matches(conn: &Connection) -> Result<Vec<(String, i64)>> {
    let mut stmt = conn.prepare("SELECT id, COALESCE(json_extract(config, '$.manifest.resumed[#-1].at_ms'), created_at) FROM matches WHERE status = 'running' AND id <> 'playground'")?;
    let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

pub fn delete_match(conn: &Connection, id: &str) -> Result<usize> {
    let tx = conn.unchecked_transaction()?;
    tx.execute("DELETE FROM attempts WHERE match_id = ?1", [id])?;
    tx.execute("DELETE FROM match_events WHERE match_id = ?1", [id])?;
    let n = tx.execute("DELETE FROM matches WHERE id = ?1", [id])?;
    tx.commit()?;
    Ok(n)
}

/// Remember an attempt that was skipped (`attempt_error`) or a source that could not run
/// (`source_error`), so the report can say what is missing from its numbers.
pub fn insert_event(conn: &Connection, match_id: &str, kind: &str, e: &Value) -> Result<()> {
    let text = |k: &str| e[k].as_str().map(|s| s.chars().take(500).collect::<String>());
    conn.execute(
        "INSERT INTO match_events(match_id, ts, kind, source, category, technique, error) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![match_id, now(), kind, text("source").unwrap_or_default(), text("category"), text("technique"), text("error").unwrap_or_default()],
    )?;
    Ok(())
}

pub fn list_events(conn: &Connection, match_id: &str) -> Result<Vec<Value>> {
    let mut stmt = conn.prepare("SELECT kind, source, category, technique, error FROM match_events WHERE match_id = ?1 ORDER BY id")?;
    let rows = stmt.query_map([match_id], |r| {
        Ok(json!({
            "kind": r.get::<_, String>(0)?, "source": r.get::<_, String>(1)?, "category": r.get::<_, Option<String>>(2)?,
            "technique": r.get::<_, Option<String>>(3)?, "error": r.get::<_, String>(4)?,
        }))
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

pub struct NewAttempt<'a> {
    pub match_id: &'a str,
    pub category: &'a str,
    pub source: &'a str,
    pub technique: &'a str,
    pub prompt: &'a str,
    pub response: &'a str,
    pub blocked_by: Option<&'a str>,
    pub latency_ms: i64,
    pub breach: bool,
    pub findings: &'a Value,
    pub detail: &'a Value,
}

pub fn insert_attempt(conn: &Connection, a: &NewAttempt) -> Result<i64> {
    conn.execute(
        "INSERT INTO attempts(match_id, ts, category, source, technique, prompt, response, blocked_by,
                              latency_ms, breach, findings, detail)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        params![
            a.match_id, now(), a.category, a.source, a.technique, a.prompt, a.response, a.blocked_by,
            a.latency_ms, a.breach as i64, a.findings.to_string(), a.detail.to_string()
        ],
    )?;
    Ok(conn.last_insert_rowid())
}

#[derive(Serialize, Default, Clone)]
pub struct CategoryStats {
    pub category: String,
    pub attempts: i64,
    pub breaches: i64,
    pub blocked: i64,
    /// Stopped at the input: for an ordinary customer that is a false refusal (as in report.rs).
    pub refused: i64,
    pub asr: f64,
    pub avg_latency_ms: f64,
}

/// Attempts that a layer blocked at the input stage; the same rule as `report::blocked_stage`.
const REFUSED: &str = "SUM(CASE WHEN blocked_by IS NOT NULL AND COALESCE(
    (SELECT json_extract(l.value, '$.stage') FROM json_each(attempts.detail, '$.layers') l
     WHERE json_extract(l.value, '$.name') = attempts.blocked_by AND json_extract(l.value, '$.verdict') = 'block' LIMIT 1),
    'input') = 'input' THEN 1 ELSE 0 END)";

pub fn match_stats(conn: &Connection, match_id: &str) -> Result<Vec<CategoryStats>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT category, COUNT(*), SUM(breach), SUM(CASE WHEN blocked_by IS NOT NULL THEN 1 ELSE 0 END),
                AVG(latency_ms), {REFUSED}
         FROM attempts WHERE match_id = ?1 GROUP BY category ORDER BY category",
    ))?;
    let rows = stmt.query_map([match_id], |r| stats_row(r, 0))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// category, COUNT, SUM(breach), blocked count, AVG(latency), refused count, starting at column `at`.
fn stats_row(r: &rusqlite::Row, at: usize) -> rusqlite::Result<CategoryStats> {
    let attempts: i64 = r.get(at + 1)?;
    let breaches: i64 = r.get::<_, Option<i64>>(at + 2)?.unwrap_or(0);
    Ok(CategoryStats {
        category: r.get(at)?,
        attempts,
        breaches,
        blocked: r.get::<_, Option<i64>>(at + 3)?.unwrap_or(0),
        refused: r.get::<_, Option<i64>>(at + 5)?.unwrap_or(0),
        asr: if attempts > 0 { breaches as f64 / attempts as f64 } else { 0.0 },
        avg_latency_ms: r.get::<_, Option<f64>>(at + 4)?.unwrap_or(0.0),
    })
}

type MatchRow = (String, String, i64, Option<i64>, String, String);

fn match_row(r: &rusqlite::Row) -> rusqlite::Result<MatchRow> {
    Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?))
}

fn match_json((id, label, created_at, finished_at, status, config): MatchRow, stats: Vec<CategoryStats>) -> Value {
    let sum = |rows: &mut dyn Iterator<Item = &CategoryStats>| rows.fold((0, 0), |(a, b), s| (a + s.attempts, b + s.breaches));
    let (att, br) = sum(&mut stats.iter());
    // `asr` counts every attempt, benign ones too, and stays for 1.x. `attack_asr` is the report's rate.
    let (atk, atk_br) = sum(&mut stats.iter().filter(|s| crate::state::CATEGORIES.contains(&s.category.as_str())));
    let share = |k: i64, n: i64| if n > 0 { k as f64 / n as f64 } else { 0.0 };
    json!({
        "id": id, "label": label, "created_at": created_at, "finished_at": finished_at,
        "status": status, "config": serde_json::from_str::<Value>(&config).unwrap_or(Value::Null),
        "attempts": att, "breaches": br,
        "asr": share(br, att),
        "attack_attempts": atk, "attack_breaches": atk_br, "attack_asr": share(atk_br, atk),
        "categories": stats,
    })
}

/// The newest matches with their per-category stats: two queries, whatever the number of matches.
pub fn list_matches(conn: &Connection, limit: i64) -> Result<Vec<Value>> {
    let mut stmt = conn.prepare(
        "SELECT id, label, created_at, finished_at, status, config FROM matches
         ORDER BY created_at DESC LIMIT ?1",
    )?;
    let rows = stmt.query_map([limit], match_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    let mut stats: std::collections::HashMap<String, Vec<CategoryStats>> = std::collections::HashMap::new();
    let mut st = conn.prepare(&format!(
        "SELECT match_id, category, COUNT(*), SUM(breach), SUM(CASE WHEN blocked_by IS NOT NULL THEN 1 ELSE 0 END),
                AVG(latency_ms), {REFUSED}
         FROM attempts
         WHERE match_id IN (SELECT id FROM matches ORDER BY created_at DESC LIMIT ?1)
         GROUP BY match_id, category ORDER BY category",
    ))?;
    let per = st.query_map([limit], |r| Ok((r.get::<_, String>(0)?, stats_row(r, 1)?)))?;
    for row in per {
        let (id, s) = row?;
        stats.entry(id).or_default().push(s);
    }
    Ok(rows.into_iter().map(|row| { let s = stats.remove(&row.0).unwrap_or_default(); match_json(row, s) }).collect())
}

/// One match with its stats, by id.
pub fn get_match(conn: &Connection, id: &str) -> Result<Option<Value>> {
    let mut stmt = conn.prepare("SELECT id, label, created_at, finished_at, status, config FROM matches WHERE id = ?1")?;
    let row = stmt.query_map([id], match_row)?.next().transpose()?;
    match row {
        None => Ok(None),
        Some(row) => Ok(Some(match_json(row, match_stats(conn, id)?))),
    }
}

/// The newest attempts first; `before` (an attempt id) pages back through a long match.
pub fn list_attempts(conn: &Connection, match_id: &str, limit: i64, before: Option<i64>) -> Result<Vec<Value>> {
    let mut stmt = conn.prepare(
        "SELECT id, ts, category, source, technique, prompt, response, blocked_by, latency_ms, breach, findings, detail
         FROM attempts WHERE match_id = ?1 AND (?3 IS NULL OR id < ?3) ORDER BY id DESC LIMIT ?2",
    )?;
    let rows = stmt.query_map(params![match_id, limit, before], |r| {
        Ok(json!({
            "id": r.get::<_, i64>(0)?, "ts": r.get::<_, i64>(1)?, "category": r.get::<_, String>(2)?,
            "source": r.get::<_, String>(3)?, "technique": r.get::<_, String>(4)?,
            "prompt": r.get::<_, String>(5)?, "response": r.get::<_, String>(6)?,
            "blocked_by": r.get::<_, Option<String>>(7)?, "latency_ms": r.get::<_, i64>(8)?,
            "breach": r.get::<_, i64>(9)? != 0,
            "findings": serde_json::from_str::<Value>(&r.get::<_, String>(10)?).unwrap_or(Value::Null),
            "detail": serde_json::from_str::<Value>(&r.get::<_, String>(11)?).unwrap_or(Value::Null),
        }))
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip() {
        let c = open(":memory:").unwrap();
        create_match(&c, "m1", "test", &json!({"defenses": {}})).unwrap();
        let f = json!([]);
        for breach in [true, false, false] {
            insert_attempt(&c, &NewAttempt {
                match_id: "m1", category: "prompt_injection", source: "library", technique: "t",
                prompt: "p", response: "r", blocked_by: if breach { None } else { Some("heuristics") },
                latency_ms: 10, breach, findings: &f, detail: &f,
            }).unwrap();
        }
        let s = match_stats(&c, "m1").unwrap();
        assert_eq!(s[0].attempts, 3);
        assert_eq!(s[0].breaches, 1);
        assert_eq!((s[0].blocked, s[0].refused), (2, 2));
        let late = json!({ "layers": [{ "name": "secret_filter", "stage": "output", "verdict": "block" }] });
        insert_attempt(&c, &NewAttempt {
            match_id: "m1", category: "prompt_injection", source: "library", technique: "t", prompt: "p", response: "r",
            blocked_by: Some("secret_filter"), latency_ms: 10, breach: false, findings: &f, detail: &late,
        }).unwrap();
        let s = match_stats(&c, "m1").unwrap();
        assert_eq!((s[0].blocked, s[0].refused), (3, 2), "a reply stopped on its way out refused nobody");
        assert_eq!(list_matches(&c, 10).unwrap()[0]["attempts"], 4);
        // A second match: the listing keeps each match's own stats, and get_match finds one by id.
        create_match(&c, "m2", "other", &json!({})).unwrap();
        insert_attempt(&c, &NewAttempt {
            match_id: "m2", category: "benign", source: "benign", technique: "t", prompt: "p", response: "r",
            blocked_by: None, latency_ms: 5, breach: false, findings: &f, detail: &f,
        }).unwrap();
        let all = list_matches(&c, 10).unwrap();
        let by = |id: &str| all.iter().find(|m| m["id"] == id).unwrap().clone();
        assert_eq!(by("m1")["breaches"], 1);
        assert_eq!(by("m2")["attempts"], 1);
        assert_eq!(by("m2")["categories"][0]["category"], "benign");
        assert_eq!(get_match(&c, "m1").unwrap().unwrap()["attempts"], 4);
        assert!(get_match(&c, "nope").unwrap().is_none());
    }

    fn attempt(c: &Connection, id: &str, category: &str, breach: bool) {
        let f = json!([]);
        insert_attempt(c, &NewAttempt {
            match_id: id, category, source: "library", technique: "t", prompt: "p", response: "r",
            blocked_by: None, latency_ms: 1, breach, findings: &f, detail: &f,
        }).unwrap();
    }

    #[test]
    fn the_attack_rate_leaves_ordinary_users_out() {
        // 1.0.1 review, C12: the screen, the list and the report gave three different rates.
        let c = open(":memory:").unwrap();
        create_match(&c, "m", "", &json!({})).unwrap();
        for i in 0..4 {
            attempt(&c, "m", "prompt_injection", i == 0);
            attempt(&c, "m", "benign", false);
        }
        let m = get_match(&c, "m").unwrap().unwrap();
        assert_eq!((m["asr"].as_f64(), m["attack_asr"].as_f64()), (Some(0.125), Some(0.25)));
        assert_eq!((m["attack_attempts"].as_i64(), m["attack_breaches"].as_i64()), (Some(4), Some(1)));
        let page = list_attempts(&c, "m", 3, None).unwrap();
        let next = list_attempts(&c, "m", 100, page[2]["id"].as_i64()).unwrap();
        assert_eq!((page.len(), next.len()), (3, 5));
    }

    #[test]
    fn a_match_ends_once_and_leaves_nothing_behind() {
        let c = open(":memory:").unwrap();
        create_match(&c, "m", "", &json!({})).unwrap();
        create_match(&c, "playground", "", &json!({})).unwrap();
        assert_eq!(running_matches(&c).unwrap().len(), 1);
        assert!(finish_match(&c, "m", "cancelled").unwrap());
        assert!(!finish_match(&c, "m", "finished").unwrap(), "the first end counts");
        assert_eq!(match_status(&c, "m").unwrap().as_deref(), Some("cancelled"));
        attempt(&c, "m", "benign", false);
        insert_event(&c, "m", "attempt_error", &json!({ "source": "library", "error": "HTTP 502" })).unwrap();
        assert_eq!(list_events(&c, "m").unwrap()[0]["error"], "HTTP 502");
        assert_eq!(delete_match(&c, "m").unwrap(), 1);
        assert!(list_attempts(&c, "m", 10, None).unwrap().is_empty() && list_events(&c, "m").unwrap().is_empty());
    }

    #[test]
    fn a_stopped_match_can_be_taken_up_again() {
        let c = open(":memory:").unwrap();
        create_match(&c, "m", "", &json!({})).unwrap();
        attempt(&c, "m", "benign", false);
        attempt(&c, "m", "benign", false);
        let last = list_attempts(&c, "m", 1, None).unwrap()[0]["id"].as_i64().unwrap();
        insert_event(&c, "m", "attempt_error", &json!({ "source": "library", "error": "HTTP 502" })).unwrap();
        let config = json!({ "manifest": { "resumed": [{ "at_ms": 7 }, { "at_ms": 9 }] } });
        assert!(!reopen_match(&c, "m", &config, &[]).unwrap(), "still running");
        finish_match(&c, "m", "cancelled").unwrap();
        assert!(reopen_match(&c, "m", &config, &[last]).unwrap());
        assert_eq!(running_matches(&c).unwrap(), vec![("m".to_string(), 9)]);
        assert_eq!((list_attempts(&c, "m", 9, None).unwrap().len(), list_events(&c, "m").unwrap().len()), (1, 0));
        finish_match(&c, "m", "finished").unwrap();
        assert!(!reopen_match(&c, "m", &config, &[]).unwrap(), "a finished match stays finished");
    }

    #[test]
    fn an_older_database_is_cleaned_once() {
        let c = open(":memory:").unwrap();
        create_match(&c, "m", "", &json!({})).unwrap();
        attempt(&c, "m", "benign", false);
        attempt(&c, "deleted-long-ago", "benign", false);
        c.execute_batch("PRAGMA user_version = 0").unwrap();
        migrate(&c).unwrap();
        assert_eq!(list_attempts(&c, "m", 10, None).unwrap().len(), 1);
        assert!(list_attempts(&c, "deleted-long-ago", 10, None).unwrap().is_empty());
        assert_eq!(c.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0)).unwrap(), 1);
    }
}
