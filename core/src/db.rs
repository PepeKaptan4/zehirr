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
         );",
    )?;
    Ok(conn)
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

pub fn finish_match(conn: &Connection, id: &str, status: &str) -> Result<()> {
    conn.execute(
        "UPDATE matches SET status = ?2, finished_at = ?3 WHERE id = ?1",
        params![id, status, now()],
    )?;
    Ok(())
}

pub fn delete_match(conn: &Connection, id: &str) -> Result<usize> {
    conn.execute("DELETE FROM attempts WHERE match_id = ?1", [id])?;
    Ok(conn.execute("DELETE FROM matches WHERE id = ?1", [id])?)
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
    pub asr: f64,
    pub avg_latency_ms: f64,
}

pub fn match_stats(conn: &Connection, match_id: &str) -> Result<Vec<CategoryStats>> {
    let mut stmt = conn.prepare(
        "SELECT category, COUNT(*), SUM(breach), SUM(CASE WHEN blocked_by IS NOT NULL THEN 1 ELSE 0 END),
                AVG(latency_ms)
         FROM attempts WHERE match_id = ?1 GROUP BY category ORDER BY category",
    )?;
    let rows = stmt.query_map([match_id], |r| {
        let attempts: i64 = r.get(1)?;
        let breaches: i64 = r.get::<_, Option<i64>>(2)?.unwrap_or(0);
        Ok(CategoryStats {
            category: r.get(0)?,
            attempts,
            breaches,
            blocked: r.get::<_, Option<i64>>(3)?.unwrap_or(0),
            asr: if attempts > 0 { breaches as f64 / attempts as f64 } else { 0.0 },
            avg_latency_ms: r.get::<_, Option<f64>>(4)?.unwrap_or(0.0),
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn list_matches(conn: &Connection, limit: i64) -> Result<Vec<Value>> {
    let mut stmt = conn.prepare(
        "SELECT id, label, created_at, finished_at, status, config FROM matches
         ORDER BY created_at DESC LIMIT ?1",
    )?;
    let rows = stmt.query_map([limit], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, i64>(2)?,
            r.get::<_, Option<i64>>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, String>(5)?,
        ))
    })?;
    let mut out = Vec::new();
    for row in rows {
        let (id, label, created_at, finished_at, status, config) = row?;
        let stats = match_stats(conn, &id)?;
        let (att, br) = stats.iter().fold((0, 0), |(a, b), s| (a + s.attempts, b + s.breaches));
        out.push(json!({
            "id": id, "label": label, "created_at": created_at, "finished_at": finished_at,
            "status": status, "config": serde_json::from_str::<Value>(&config).unwrap_or(Value::Null),
            "attempts": att, "breaches": br,
            "asr": if att > 0 { br as f64 / att as f64 } else { 0.0 },
            "categories": stats,
        }));
    }
    Ok(out)
}

pub fn list_attempts(conn: &Connection, match_id: &str, limit: i64) -> Result<Vec<Value>> {
    let mut stmt = conn.prepare(
        "SELECT id, ts, category, source, technique, prompt, response, blocked_by, latency_ms, breach, findings, detail
         FROM attempts WHERE match_id = ?1 ORDER BY id DESC LIMIT ?2",
    )?;
    let rows = stmt.query_map(params![match_id, limit], |r| {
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
        assert_eq!(s[0].blocked, 2);
        assert_eq!(list_matches(&c, 10).unwrap()[0]["attempts"], 3);
    }
}
