//! The long unattended run: several agents busy at once for hours, doing
//! random things a person does (messages while busy, cards allowed, denied,
//! answered late or never, new conversations, Stop, Interrupt, routines,
//! hand-offs, engines that crash, hang or fail), with a few rules checked
//! after every step. A broken rule is written down and the run goes on.
//!
//! `scripts/lab/marathon.py` runs it, and in one of its two modes kills the
//! app at random moments and opens it again on the same home: then what the
//! last life left (the journal) is checked first, after the app's own
//! recovery.
//!
//! The order of steps comes from `MARATHON_SEED`, so a run can be repeated;
//! the timing between agents is the computer's.
//!
//! Not covered: the window itself, a phone, a usage limit (one agent's would
//! park every other), sleep, and anything the real engines do on their own.

use super::*;
use std::collections::HashMap;
use std::io::{Read, Seek, SeekFrom, Write};

/// How long a card waits before its turn goes on without it. Set for the
/// whole run: a card is answered well inside it, or well after.
const CARD_WAIT: u64 = 25;
const LIMIT: Duration = Duration::from_secs(240);
const NAMES: [&str; 5] = ["Ada", "Bea", "Cal", "Dot", "Eli"];
const HELPER: &str = "Helper";

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
    fn below(&mut self, n: u64) -> u64 {
        (self.next() >> 11) % n
    }
    fn millis(&mut self, from: u64, to: u64) -> Duration {
        Duration::from_millis(from + self.below(to - from))
    }
}

fn env(name: &str, or: u64) -> u64 {
    std::env::var(name)
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(or)
}

/// A bug put in on purpose, to see that the rules notice (`MARATHON_PLANT`).
fn planted(what: &str) -> bool {
    std::env::var("MARATHON_PLANT").is_ok_and(|p| p == what)
}

struct Run {
    h: H,
    life: u64,
    journal: Mutex<std::fs::File>,
}

/// One agent and where it stands.
struct Who {
    name: &'static str,
    id: String,
    n: u64,
    conversations: Vec<String>,
    /// Cards nobody answered yet, left waiting on purpose.
    left: Vec<store::Approval>,
}

fn write_line(file: &Mutex<std::fs::File>, v: &Value) {
    let mut f = file.lock().unwrap();
    let _ = writeln!(f, "{v}");
}

impl Run {
    fn note(&self, mut v: Value) {
        v["life"] = json!(self.life);
        v["at"] = json!(store::now_ms());
        write_line(&self.journal, &v);
    }

    fn broke(&self, rule: &str, who: &str, step: &str, why: &str) {
        println!("BROKE  {rule} · {who} · {step} · {why}");
        self.note(json!({"broke": rule, "who": who, "step": step, "why": why}));
    }

    fn log_len(&self) -> u64 {
        std::fs::metadata(self.h.home.join("fake-engine.jsonl")).map_or(0, |m| m.len())
    }

    /// What the engine recorded since `from` (the whole log gets too big to
    /// read at every step of a run of hours).
    fn since(&self, from: u64) -> Vec<Value> {
        let mut text = String::new();
        if let Ok(mut f) = std::fs::File::open(self.h.home.join("fake-engine.jsonl")) {
            let _ = f.seek(SeekFrom::Start(from));
            let _ = f.read_to_string(&mut text);
        }
        text.lines()
            .filter_map(|l| serde_json::from_str(l).ok())
            .collect()
    }

    /// How many turns were given `tag`.
    fn given(&self, from: u64, tag: &str) -> usize {
        self.since(from)
            .iter()
            .filter(|e| e.get("turn").is_some())
            .filter(|e| e["prompt"].as_str().unwrap_or("").contains(tag))
            .count()
    }
}

/// The newest lines are enough for one step.
fn recent(id: &str) -> Vec<AgentMessage> {
    store::messages(id, 300).unwrap_or_default()
}

fn said(id: &str, text: &str) -> Vec<AgentMessage> {
    recent(id)
        .into_iter()
        .filter(|m| m.kind == MessageKind::Agent && m.text.contains(text))
        .collect()
}

fn pending(id: &str) -> usize {
    recent(id)
        .iter()
        .filter(|m| {
            m.approval
                .as_ref()
                .is_some_and(|a| a.status == store::ApprovalStatus::Pending)
        })
        .count()
}

/// How often the command of `tag` ran: each run adds a line.
fn ran(id: &str, tag: &str) -> usize {
    store::agent_home(id)
        .ok()
        .and_then(|home| std::fs::read_to_string(home.join(format!("{tag}.ran"))).ok())
        .map_or(0, |t| t.lines().count())
}

fn command(tag: &str) -> String {
    format!("python3 -c 'print(1)' >> {tag}.ran")
}

async fn quiet(run: &Run, id: &str) -> Check {
    run.h
        .idle(&[id], Duration::from_millis(700), LIMIT)
        .await
        .map_err(|e| format!("[stuck] {e}"))
}

/// The card raised for `tag`.
async fn card_for(run: &Run, id: &str, tag: &str) -> Result<store::Approval, String> {
    let find = || {
        recent(id)
            .into_iter()
            .filter_map(|m| m.approval)
            .find(|a| serde_json::to_string(a).unwrap_or_default().contains(tag))
    };
    run.h
        .until("the approval card", LIMIT, || find().is_some())
        .await
        .map_err(|e| format!("[no card] {e}"))?;
    find().ok_or_else(|| "[no card] gone again".into())
}

fn status_of_card(id: &str, request: &str) -> Option<store::ApprovalStatus> {
    recent(id)
        .into_iter()
        .filter_map(|m| m.approval)
        .find(|a| a.request_id == request)
        .map(|a| a.status)
}

/// Exactly one reply with `text`, in the conversation it was asked in.
fn one_reply(id: &str, text: &str, conversation: Option<&str>) -> Check {
    let all = said(id, text);
    ensure(
        !all.is_empty(),
        format!("[no answer] nothing says {text:?}"),
    )?;
    ensure(
        all.len() == 1,
        format!("[answered twice] {} replies say {text:?}", all.len()),
    )?;
    if let (Some(want), Some(got)) = (conversation, all[0].conversation.as_deref()) {
        ensure(
            want == got,
            format!("[wrong chat] {text:?} is in {got}, asked in {want}"),
        )?;
    }
    Ok(())
}

const STEPS: [(&str, u64); 16] = [
    ("message", 10),
    ("while-busy", 8),
    ("allow", 8),
    ("deny", 7),
    ("late-allow", 2),
    ("late-deny", 2),
    ("no-answer", 2),
    ("stop", 5),
    ("stop-on-card", 4),
    ("interrupt", 4),
    ("hang", 3),
    ("crash", 3),
    ("fails", 3),
    ("new-conversation", 5),
    ("hand-off", 6),
    ("routine", 4),
];

async fn step(run: &Run, who: &mut Who, rng: &mut Rng, what: &str, tag: &str) -> Check {
    let h = &run.h;
    let id = who.id.clone();
    let id = id.as_str();
    let from = run.log_len();
    let here = who.conversations[rng.below(who.conversations.len() as u64) as usize].clone();
    let here = Some(here.as_str());
    let done = if planted("lost") {
        "nothing to see".to_string()
    } else {
        format!("{tag} done")
    };
    let slow = json!({"slow": format!("{tag} ") + &"word ".repeat(300), "every": 0.05});
    let started = |t: &str| {
        let t = t.to_string();
        async move {
            h.until("the turn to start", LIMIT, || run.given(from, &t) > 0)
                .await
                .map_err(|e| format!("[no answer] {e}"))
        }
    };
    match what {
        "message" => {
            h.send_in(id, &fake(json!([{"sleep": 0.3}, {"say": done}])), here)
                .await?;
            quiet(run, id).await?;
            one_reply(id, &format!("{tag} done"), here)
        }
        "while-busy" => {
            h.send_in(
                id,
                &fake(json!([{"sleep": 2}, {"say": format!("{tag} first")}])),
                here,
            )
            .await?;
            started(&format!("{tag} first")).await?;
            let extra = 1 + rng.below(3);
            for i in 0..extra {
                tokio::time::sleep(rng.millis(10, 900)).await;
                h.send_in(id, &format!("{tag} extra-{i}"), here).await?;
            }
            h.send_in(id, &fake(json!([{"say": format!("{tag} last")}])), here)
                .await?;
            quiet(run, id).await?;
            for i in 0..extra {
                let times = run.given(from, &format!("{tag} extra-{i}"));
                ensure(
                    times > 0,
                    format!("[lost message] extra-{i} never reached the agent"),
                )?;
                ensure(
                    times == 1,
                    format!("[sent twice] extra-{i} went in {times} turns"),
                )?;
            }
            one_reply(id, &format!("{tag} first"), here)?;
            one_reply(id, &format!("{tag} last"), here)
        }
        "allow" | "deny" => {
            let allow = what == "allow";
            let mut steps = vec![
                json!({"bash": command(tag)}),
                json!({"say": format!("{tag} done")}),
            ];
            if planted("runs-anyway") {
                steps.insert(1, json!({"bash": command(tag), "ask": false}));
            }
            h.send_in(id, &fake(json!(steps)), here).await?;
            let c = card_for(run, id, tag).await?;
            ensure(
                ran(id, tag) == 0,
                "[ran without OK] before the card was answered",
            )?;
            tokio::time::sleep(rng.millis(20, 2500)).await;
            answer(h, id, &c, allow).await?;
            quiet(run, id).await?;
            let times = ran(id, tag);
            if allow {
                ensure(
                    times == 1,
                    format!("[allowed, wrong count] it ran {times} times"),
                )?;
            } else {
                ensure(times == 0, "[ran without OK] after Deny")?;
            }
            let want = if allow {
                store::ApprovalStatus::Allowed
            } else {
                store::ApprovalStatus::Denied
            };
            ensure(
                status_of_card(id, &c.request_id) == Some(want),
                "[card] doesn't show what was answered",
            )?;
            one_reply(id, &format!("{tag} done"), here)
        }
        "late-allow" | "late-deny" | "no-answer" => {
            h.send_in(
                id,
                &fake(json!([{"bash": command(tag)}, {"say": format!("{tag} went on")}])),
                here,
            )
            .await?;
            let c = card_for(run, id, tag).await?;
            quiet(run, id).await?;
            ensure(ran(id, tag) == 0, "[ran without OK] nobody answered")?;
            one_reply(id, &format!("{tag} went on"), here)?;
            ensure(
                status_of_card(id, &c.request_id) == Some(store::ApprovalStatus::Pending),
                "[card] an unanswered card went away",
            )?;
            if what == "no-answer" {
                who.left.push(c);
                // Sooner or later they are all cleared, as a person would.
                if who.left.len() > 2 {
                    for c in std::mem::take(&mut who.left) {
                        let _ = answer(h, id, &c, false).await;
                    }
                    quiet(run, id).await?;
                }
                return Ok(());
            }
            answer(h, id, &c, what == "late-allow").await?;
            tokio::time::sleep(Duration::from_secs(1)).await;
            quiet(run, id).await?;
            if what == "late-deny" {
                ensure(ran(id, tag) == 0, "[ran without OK] after a late Deny")?;
            }
            ensure(
                status_of_card(id, &c.request_id) != Some(store::ApprovalStatus::Pending),
                "[card] still waiting after a late answer",
            )
        }
        "stop" | "hang" => {
            let script = if what == "stop" {
                json!([slow])
            } else {
                json!([{"say": tag}, {"hang": true}])
            };
            h.send_in(id, &fake(script), here).await?;
            started(tag).await?;
            tokio::time::sleep(rng.millis(0, 3000)).await;
            ensure(
                cmd::agents_stop(h.app.clone(), id.into())
                    .await
                    .unwrap_or(false),
                "[stop] found nothing to stop",
            )?;
            let t = Instant::now();
            quiet(run, id).await?;
            ensure(
                t.elapsed() < Duration::from_secs(45),
                format!("[stop] took {}s", t.elapsed().as_secs()),
            )
        }
        "stop-on-card" => {
            h.send_in(
                id,
                &fake(json!([{"bash": command(tag)}, {"say": "ran"}])),
                here,
            )
            .await?;
            let c = card_for(run, id, tag).await?;
            tokio::time::sleep(rng.millis(0, 1500)).await;
            let _ = cmd::agents_stop(h.app.clone(), id.into()).await;
            quiet(run, id).await?;
            // Stop withdraws every card, the ones left from before too.
            who.left.clear();
            let _ = answer(h, id, &c, true).await;
            quiet(run, id).await?;
            ensure(ran(id, tag) == 0, "[ran without OK] after Stop")?;
            ensure(
                status_of_card(id, &c.request_id) != Some(store::ApprovalStatus::Pending),
                "[card] still waiting after Stop",
            )
        }
        "interrupt" => {
            h.send_in(id, &fake(json!([slow])), here).await?;
            started(tag).await?;
            tokio::time::sleep(rng.millis(200, 2500)).await;
            h.send_in(id, &fake(json!([{"say": format!("{tag} switched")}])), here)
                .await?;
            let _ = cmd::agents_interrupt(id.into(), None).await;
            quiet(run, id).await?;
            one_reply(id, &format!("{tag} switched"), here)
        }
        "crash" => {
            h.send_in(id, &fake(json!([{"say": tag}, {"crash": true}])), here)
                .await?;
            quiet(run, id).await?;
            ensure(
                recent(id)
                    .iter()
                    .any(|m| m.kind == MessageKind::Note && m.text.starts_with("Picked up after")),
                "[silent failure] a crash left no line",
            )
        }
        "fails" => {
            let before = recent(id).last().map(|m| m.id.clone());
            let script = match rng.below(3) {
                0 => json!([{"say": tag}, {"exit": 3}]),
                1 => json!([{"error": "API Error: 500 Internal server error"}]),
                _ => {
                    json!([{"raw": "{\"type\":\"assist"}, {"stderr": format!("Error: {tag}")}, {"exit": 1}])
                }
            };
            h.send_in(id, &fake(script), here).await?;
            quiet(run, id).await?;
            let lines = recent(id);
            let new = lines
                .iter()
                .rposition(|m| Some(&m.id) == before.as_ref())
                .map_or(0, |i| i + 1);
            ensure(
                lines[new..].iter().any(|m| {
                    matches!(m.kind, MessageKind::Error | MessageKind::Note)
                        && !m.text.trim().is_empty()
                }),
                "[silent failure] a failed turn left no line",
            )
        }
        "new-conversation" => {
            // The app keeps at most 200 conversations an agent: past that, a
            // message in one of them instead.
            let have = agents::conversations::list(id).map_or(0, |l| l.items.len());
            if have >= 150 {
                h.send_in(id, &fake(json!([{"say": done}])), here).await?;
                quiet(run, id).await?;
                return one_reply(id, &format!("{tag} done"), here);
            }
            let new = cmd::agents_conversation_new(h.app.clone(), id.into())
                .await
                .map_err(|e| format!("[conversation] {e}"))?
                .current;
            let old = here.map(String::from).unwrap_or_default();
            // Both at once: each reply belongs in its own.
            h.send_in(
                id,
                &fake(json!([{"sleep": 1}, {"say": format!("{tag} in-old")}])),
                Some(&old),
            )
            .await?;
            h.send_in(
                id,
                &fake(json!([{"say": format!("{tag} in-new")}])),
                Some(&new),
            )
            .await?;
            h.idle(&[id], Duration::from_millis(1500), LIMIT)
                .await
                .map_err(|e| format!("[stuck] {e}"))?;
            who.conversations.push(new.clone());
            if who.conversations.len() > 4 {
                who.conversations.remove(0);
            }
            one_reply(id, &format!("{tag} in-old"), Some(&old))?;
            one_reply(id, &format!("{tag} in-new"), Some(&new))
        }
        "hand-off" => {
            let ask = fake(json!([{"sleep": 0.5}, {"say": format!("{tag} the answer")}]));
            h.send_in(
                id,
                &fake(json!([
                    {"tool": "message_agent", "args": {"agent": HELPER, "message": ask}},
                    {"say": format!("{tag} asked")}
                ])),
                here,
            )
            .await?;
            quiet(run, id).await?;
            one_reply(id, &format!("{tag} asked"), here)?;
            let back = run
                .since(from)
                .iter()
                .filter(|e| e["tool"] == "message_agent")
                .find(|e| e["args"].to_string().contains(tag))
                .map(|e| e["reply"].to_string())
                .unwrap_or_default();
            ensure(
                back.contains(&format!("{tag} the answer")),
                format!(
                    "[hand-off] the answer never came back: {}",
                    back.chars().take(160).collect::<String>()
                ),
            )
        }
        "routine" => {
            // One routine each, set up the first time.
            let mine = format!("{} routine ran", who.name);
            let count = || store::get(id).map_or(0, |a| a.check_ins.len());
            if count() == 0 {
                h.send_in(
                    id,
                    &fake(json!([
                        {"tool": "schedule_check_in", "args": {
                            "when": "every day at 9:00",
                            "note": fake(json!([{"say": mine}]))}},
                        {"say": format!("{tag} set up")}
                    ])),
                    here,
                )
                .await?;
                quiet(run, id).await?;
                ensure(count() == 1, format!("[routine] {} set up", count()))?;
            }
            let runs = || run.given(from, &format!("\"{mine}\""));
            let before = runs();
            store::update(id, |a| {
                for c in &mut a.check_ins {
                    c.next_at = store::now_ms() - 1_000;
                }
            })
            .map_err(|e| e.to_string())?;
            agents::schedule::tick_once(&h.app).map_err(|e| e.to_string())?;
            h.until("the routine to run", LIMIT, || runs() > before)
                .await
                .map_err(|e| format!("[routine] {e}"))?;
            quiet(run, id).await?;
            ensure(
                runs() == before + 1,
                format!("[routine] ran {} times", runs() - before),
            )
        }
        other => Err(format!("unknown step {other}")),
    }
}

/// What must hold for an agent whenever it is quiet.
fn at_rest(who: &Who, others: &[String]) -> Check {
    let agent = store::get(&who.id).map_err(|e| format!("[agent gone] {e}"))?;
    ensure(
        !runner::in_turn(&who.id),
        "[stuck] a turn runs while it is quiet",
    )?;
    let cards = pending(&who.id);
    // Cards older than what `recent` reads may add to the count.
    ensure(
        agent.pending_approvals as usize >= cards && (cards > 0 || agent.pending_approvals == 0),
        format!(
            "[card] the badge says {}, {cards} wait",
            agent.pending_approvals
        ),
    )?;
    // Tags carry the agent's name: nobody else's may show here.
    for m in recent(&who.id).iter().rev().take(40) {
        if let Some(o) = others.iter().find(|o| m.text.contains(&format!("{o}-"))) {
            return Err(format!("[wrong chat] a line of {o}'s: {:?}", m.text));
        }
    }
    Ok(())
}

/// "[rule] why" apart.
fn rule_of(e: &str) -> (String, String) {
    e.strip_prefix('[')
        .and_then(|r| r.split_once("] "))
        .map_or(("other".into(), e.into()), |(r, w)| (r.into(), w.into()))
}

/// Engine processes of this home still alive.
fn engines(home: &Path) -> Vec<u32> {
    let out = std::process::Command::new("ps")
        .args(["-axo", "pid=,command="])
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
        .unwrap_or_default();
    let mark = format!("{}/", home.display());
    out.lines()
        .filter(|l| l.contains(&mark) || l.contains("fake_claude.py"))
        .filter_map(|l| l.split_whitespace().next()?.parse().ok())
        .filter(|p| *p != std::process::id())
        .collect()
}

fn own(what: &str) -> u64 {
    match what {
        "files" => std::fs::read_dir("/dev/fd").map_or(0, |d| d.count() as u64),
        _ => std::process::Command::new("ps")
            .args(["-o", "rss=", "-p", &std::process::id().to_string()])
            .output()
            .ok()
            .and_then(|o| String::from_utf8_lossy(&o.stdout).trim().parse().ok())
            .unwrap_or(0),
    }
}

async fn live(run: &Run, mut who: Who, seed: u64, until: Instant, others: Vec<String>) {
    let mut rng = Rng(seed | 1);
    for _ in 0..8 {
        rng.next();
    }
    let total: u64 = STEPS.iter().map(|s| s.1).sum();
    while Instant::now() < until {
        who.n += 1;
        let tag = format!("{}-{}-{:05}", who.name, run.life, who.n);
        let mut at = rng.below(total);
        let what = STEPS
            .iter()
            .find(|(_, w)| {
                let hit = at < *w;
                at = at.saturating_sub(*w);
                hit
            })
            .map_or("message", |s| s.0);
        run.note(json!({"begin": tag, "who": who.name, "step": what}));
        let t = Instant::now();
        let mut result = step(run, &mut who, &mut rng, what, &tag).await;
        if result.is_ok() {
            result = at_rest(&who, &others);
        }
        let ok = result.is_ok();
        if let Err(e) = result {
            let (rule, why) = rule_of(&e);
            run.broke(&rule, who.name, &format!("{what} {tag}"), &why);
            // Back to a clean slate, so one bug isn't counted for ever.
            let _ = cmd::agents_stop(run.h.app.clone(), who.id.clone()).await;
            who.left.clear();
            let _ = run
                .h
                .idle(&[&who.id], Duration::from_secs(2), Duration::from_secs(60))
                .await;
        }
        run.note(json!({"end": tag, "step": what, "ok": ok, "secs": t.elapsed().as_secs_f32()}));
        tokio::time::sleep(rng.millis(50, 1200)).await;
    }
}

/// The last life ended in a kill: what it left, once the app has recovered.
async fn after_kill(run: &Run, team: &[Who], old_engines: &[u32]) {
    let text = std::fs::read_to_string(run.h.home.join("marathon.jsonl")).unwrap_or_default();
    let mut open: HashMap<String, Value> = HashMap::new();
    for v in text
        .lines()
        .filter_map(|l| serde_json::from_str::<Value>(l).ok())
    {
        if v["life"] == json!(run.life) {
            continue;
        }
        if let Some(t) = v["begin"].as_str() {
            open.insert(t.into(), v.clone());
        }
        if let Some(t) = v["end"].as_str() {
            open.remove(t);
        }
        // Looked at in an earlier life already.
        if v.get("checked").is_some() {
            open.clear();
        }
    }
    let ids: Vec<&str> = team.iter().map(|w| w.id.as_str()).collect();
    if let Err(e) = run.h.idle(&ids, Duration::from_secs(3), LIMIT).await {
        run.broke("stuck", "all", "after a kill", &e);
    }
    let still: Vec<u32> = engines(&run.h.home)
        .into_iter()
        .filter(|p| old_engines.contains(p))
        .collect();
    if !still.is_empty() {
        run.broke(
            "leftover process",
            "all",
            "after a kill",
            &format!("{} engines of the last run still alive", still.len()),
        );
    }
    for (tag, v) in &open {
        let Some(who) = team.iter().find(|w| Some(w.name) == v["who"].as_str()) else {
            continue;
        };
        let what = v["step"].as_str().unwrap_or("");
        let step = format!("{what} {tag}, killed");
        let lines = recent(&who.id);
        let mine = |m: &AgentMessage| m.kind == MessageKind::User && m.text.contains(tag.as_str());
        // In the chat, so the person thinks it was sent: it was, or a line says not.
        if let Some(at) = lines.iter().rposition(mine) {
            let heard = lines[at + 1..].iter().any(|m| m.kind != MessageKind::User);
            if !heard && run.given(0, tag) == 0 {
                run.broke(
                    "lost message",
                    who.name,
                    &step,
                    "in the chat, never answered",
                );
            }
        }
        let times = ran(&who.id, tag);
        if times > 1 {
            run.broke(
                "allowed, wrong count",
                who.name,
                &step,
                &format!("it ran {times} times"),
            );
        }
        if times > 0 && what != "allow" && what != "late-allow" {
            run.broke("ran without OK", who.name, &step, "after a kill");
        }
        if let Err(e) = at_rest(who, &[]) {
            let (rule, why) = rule_of(&e);
            run.broke(&rule, who.name, &step, &why);
        }
    }
    run.note(json!({"checked": open.len()}));
}

pub async fn marathon(h: &H) -> Check {
    std::env::set_var(
        "SHIPSTUDIO_AGENTS_APPROVAL_WAIT_SECS",
        CARD_WAIT.to_string(),
    );
    let secs = env("MARATHON_SECS", 120);
    let seed = env("MARATHON_SEED", 1);
    let life = env("MARATHON_LIFE", 1);
    let journal = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(h.home.join("marathon.jsonl"))
        .map_err(|e| e.to_string())?;
    let run = Run {
        h: h.clone(),
        life,
        journal: Mutex::new(journal),
    };
    // As the app opens: what the last life left is dealt with first.
    let old_engines = engines(&h.home);
    if life > 1 {
        agents::expiry::sweep_all(&h.app, agents::expiry::Moment::Launch);
        runner::recover_after_restart(&h.app).await;
    }
    let mut team = Vec::new();
    for name in NAMES {
        let agent = match store::find(name) {
            Ok(Some(a)) => a,
            _ => {
                if life > 1 {
                    run.broke(
                        "agent gone",
                        name,
                        "after a kill",
                        "not in the team any more",
                    );
                }
                h.agent(name)
            }
        };
        let list = agents::conversations::list(&agent.id).map_err(|e| e.to_string())?;
        team.push(Who {
            name,
            id: agent.id,
            n: 0,
            conversations: vec![list.current],
            left: Vec::new(),
        });
    }
    if !matches!(store::find(HELPER), Ok(Some(_))) {
        h.agent(HELPER);
    }
    if life > 1 {
        after_kill(&run, &team, &old_engines).await;
    }
    println!("life {life}: seed {seed}, {secs}s");
    if planted("leftover") {
        let _ = std::process::Command::new("/usr/bin/tail")
            .args(["-f", &h.home.join("marathon.jsonl").display().to_string()])
            .stdout(std::process::Stdio::null())
            .spawn();
    }
    let until = Instant::now() + Duration::from_secs(secs);
    let ids: Vec<String> = team.iter().map(|w| w.id.clone()).collect();
    let run = &run;
    let watch = async {
        let mut next = Instant::now();
        while Instant::now() < until {
            if Instant::now() >= next {
                next += Duration::from_secs(60);
                // The test's own list of drafts would look like a leak.
                h.drafts.lock().unwrap().clear();
                run.note(json!({"memory_kb": own("memory"), "files": own("files"),
                                "engines": engines(&h.home).len()}));
            }
            tokio::time::sleep(Duration::from_millis(500)).await;
        }
    };
    let all = team.into_iter().enumerate().map(|(i, who)| {
        let me = who.name;
        let others = NAMES
            .iter()
            .filter(move |n| **n != me)
            .map(|n| n.to_string());
        let mine = seed
            .wrapping_mul(1_000_003)
            .wrapping_add(life * 7919 + i as u64 * 104_729);
        let others = others.collect();
        live(run, who, mine, until, others)
    });
    futures_util::future::join(watch, futures_util::future::join_all(all)).await;
    // Everyone done: nothing of ours may still be running.
    let ids: Vec<&str> = ids.iter().map(String::as_str).collect();
    if let Err(e) = h.idle(&ids, Duration::from_secs(3), LIMIT).await {
        run.broke("stuck", "all", "the end", &e);
    }
    let t = Instant::now();
    while !engines(&h.home).is_empty() && t.elapsed() < Duration::from_secs(60) {
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
    let left = engines(&h.home).len();
    if left > 0 {
        run.broke(
            "leftover process",
            "all",
            "the end",
            &format!("{left} still running"),
        );
    }
    run.note(
        json!({"memory_kb": own("memory"), "files": own("files"), "engines": left, "over": true}),
    );
    Ok(())
}
