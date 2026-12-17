//! A card never stops the work and is never forgotten (child of parked.rs):
//! the grace and the parked answer, what a parked step is, the go-live card
//! a hand-off ends on, late answers, dedupe and expiry.

use super::*;
use crate::agents::expiry::{self, Moment};
use crate::agents::mcp;
use crate::agents::store::{Approval, ApprovalStatus, NewAgent};
use serde_json::json;

fn with_root<F: FnOnce()>(f: F) {
    let _serial = store::tests_lock();
    let dir = tempfile::tempdir().unwrap();
    store::set_root_for_tests(Some(dir.path().to_path_buf()));
    f();
    store::set_root_for_tests(None);
}

fn agent(name: &str) -> store::Agent {
    store::create(NewAgent {
        name: name.into(),
        role: "Ships the site".into(),
        instructions: String::new(),
        shape: None,
        color: None,
        is_main: false,
    })
    .unwrap()
}

fn card(id: &str, tool: &str, input: serde_json::Value) -> Approval {
    let mut a = mcp::new_card(
        id.into(),
        "Run a command".into(),
        String::new(),
        Some((tool, &input)),
    );
    a.summary = Some(format!("Publish the experts ({id})"));
    a
}

fn post(agent_id: &str, approval: Approval, ts: i64) -> AgentMessage {
    let mut m = new_message(agent_id, MessageKind::Approval, "");
    m.ts = ts;
    m.conversation = Some("second".into());
    m.approval = Some(approval);
    store::append_message(&m).unwrap();
    store::refresh_pending(agent_id);
    m
}

#[test]
fn a_call_waits_a_short_grace_then_is_parked_not_refused() {
    assert_eq!(mcp::PARK_GRACE_SECS, 20);
    assert_eq!(mcp::approval_wait(), std::time::Duration::from_secs(20));
    // Well inside every engine's own tool timeout.
    assert!(mcp::PARK_GRACE_SECS + 60 < mcp::APPROVAL_WAIT_SECS + 60);
    // What the engine is told: parked, carry on, don't route around it,
    // list it at the end. Never "stop".
    let told = mcp::NOT_YET;
    for words in [
        "Parked, not refused",
        "Carry on with everything else",
        "don't work around it by another route",
        "Waiting on you",
    ] {
        assert!(told.contains(words), "{words}");
    }
    assert!(!told.contains("then stop"));
    assert!(!plan_grant::WAITING.contains("then stop"));
    // An answer inside the grace is the one the call gets, inline.
    assert_eq!(
        mcp::read_wait(Some(Some(true)), || None),
        mcp::Answer::Allowed
    );
    assert_eq!(mcp::read_wait(None, || None), mcp::Answer::NotYet);
}

#[test]
fn a_turn_remembers_what_it_parked_once_until_it_ends() {
    note_parked("parked-a", "r1");
    note_parked("parked-a", "r1");
    note_parked("parked-a", "r2");
    assert_eq!(
        take_parked("parked-a"),
        vec!["r1".to_string(), "r2".to_string()]
    );
    assert!(take_parked("parked-a").is_empty());
}

#[test]
fn a_parked_card_is_a_step_with_its_kind_target_and_exact_call() {
    with_root(|| {
        let b = agent("Memberstack");
        let input = json!({ "command": "git push origin main" });
        let a = card("r1", "Bash", input.clone());
        let item = item_for(&b, &a).unwrap();
        assert_eq!(item.agent.name, "Memberstack");
        assert_eq!(item.tool.as_deref(), Some("Bash"));
        assert_eq!(item.input.as_ref(), Some(&input));
        assert_eq!(item.words, "Publish the experts (r1)");
        // Answered already: not parked.
        let mut done = a.clone();
        done.status = ApprovalStatus::Allowed;
        assert!(item_for(&b, &done).is_none());
        // A card with no call behind it (a push, an "OK?") is granted by its ask.
        let mut push = a;
        push.tool = None;
        push.input = None;
        let item = item_for(&b, &push).unwrap();
        assert_eq!(item.key, expiry::key_for(&push));
        assert!(item.tool.is_none());
    });
}

/// The owner, 17 Dec 2026: the Chief handed the experts publish to the
/// Memberstack agent, which parked it in its own chat. Now the hand-off ends
/// on ONE go-live card in the Chief's chat, naming who does each step.
#[test]
fn a_hand_off_ends_on_one_go_live_card_naming_each_teammate() {
    with_root(|| {
        let chief = agent("Chief");
        let b = agent("Memberstack");
        let one = item_for(
            &b,
            &card("r1", "Bash", json!({ "command": "git push origin main" })),
        )
        .unwrap();
        let two = item_for(
            &chief,
            &card("r2", "Bash", json!({ "command": "vercel --prod" })),
        )
        .unwrap();
        let plan = go_live_plan(&chief.id, &[one.clone(), two.clone()]);
        assert_eq!(plan.actions.len(), 2);
        assert_eq!(
            plan.actions[0].summary,
            "Memberstack: Publish the experts (r1)"
        );
        assert_eq!(plan.actions[1].summary, "Publish the experts (r2)");
        // Kept beside the chat, so a late Allow (days later, after a
        // restart) still knows what each step grants and whose it is.
        save(&chief.id, "golive-1", &[one.clone(), two.clone()]);
        assert_eq!(load(&chief.id, "golive-1"), Some(vec![one, two]));
        assert_eq!(load(&chief.id, "other"), None);
        // What each agent is told when it's answered.
        let yes = go_live_prompt("Chief", "Publish the experts", true);
        assert!(yes.contains("allowed") && yes.contains("report"));
        let no = go_live_prompt("Chief", "Publish the experts", false);
        assert!(no.contains("said no") && no.contains("another way"));
    });
}

#[test]
fn the_waiting_line_lists_every_parked_step() {
    with_root(|| {
        let b = agent("Ops");
        let items: Vec<Parked> = ["r1", "r2"]
            .iter()
            .map(|id| item_for(&b, &card(id, "Bash", json!({ "command": "git push" }))).unwrap())
            .collect();
        assert_eq!(
            waiting_line(&items),
            "Waiting on you: Publish the experts (r1) · Publish the experts (r2)"
        );
    });
}

/// A late Allow tells the agent to do exactly that and finish; a late No to
/// adjust and report. Both name the ask in its plain words.
#[test]
fn late_answers_say_what_to_do_next() {
    let a = card("r1", "Bash", json!({ "command": "git push origin main" }));
    let yes = mcp::late_allow_prompt(&a);
    assert!(yes.contains("Publish the experts (r1)"));
    assert!(yes.contains("Do it now, exactly that"));
    assert!(yes.contains("report"));
    let no = mcp::late_deny_prompt(&a);
    assert!(no.contains("said no") && no.contains("Publish the experts (r1)"));
    assert!(no.contains("report"));
}

/// A late answer goes to the conversation the card was raised in, wherever
/// the agent is now: the card record carries it.
#[test]
fn a_parked_card_remembers_its_conversation() {
    with_root(|| {
        let b = agent("Ops");
        post(
            &b.id,
            card("r1", "Bash", json!({ "command": "git push" })),
            store::now_ms(),
        );
        let m = store::card(&b.id, "r1").unwrap();
        assert_eq!(m.conversation.as_deref(), Some("second"));
    });
}

/// Only the same request, by its exact inputs, waits on an open card: a
/// Bash call's reworded `description` doesn't make it another ask, a
/// different command with the same summary line does.
#[test]
fn only_the_same_action_can_wait_on_a_parked_card() {
    with_root(|| {
        let b = agent("Ops");
        let push = card("r1", "Bash", json!({ "command": "git push" }));
        post(&b.id, push, store::now_ms());
        let lookup = |command: &str| {
            let input = json!({ "command": command, "description": "Try again" });
            let retry = card("r1", "Bash", input);
            mcp::open_card_id_for(&b.id, &expiry::key_for(&retry))
        };
        assert_eq!(lookup("git push").as_deref(), Some("r1"));
        assert_eq!(lookup("git push --force"), None);
    });
}

/// Two long messages that share the start the card shows are two asks.
#[test]
fn a_shared_display_prefix_does_not_make_two_messages_the_same() {
    let key = |end: &str| {
        let body = "x".repeat(1300) + end;
        expiry::tool_key("mcp__mail__send", &json!({ "body": body }))
    };
    assert_ne!(key("a"), key("b"));
}

/// Unanswered for a day, a card expires, and the agent is told.
#[test]
fn an_unanswered_card_expires_after_a_day_with_a_line() {
    assert_eq!(expiry::CARD_STAYS_SECS, 24 * 3600);
    assert_eq!(
        expiry::expired_line("Push to main"),
        "Expired unanswered: Push to main. Ask again if you still want it."
    );
    with_root(|| {
        let b = agent("Ops");
        let now = store::now_ms();
        post(
            &b.id,
            card("r1", "Bash", json!({ "command": "git push" })),
            now,
        );
        let hour = 3_600_000;
        assert!(expiry::sweep_store(&b.id, Moment::Tick, now + 23 * hour, &|_| false).is_empty());
        let gone = expiry::sweep_store(&b.id, Moment::Tick, now + 24 * hour, &|_| false);
        assert_eq!(gone.len(), 1);
        assert!(expiry::stale_tells(gone[0].approval.as_ref().unwrap()));
    });
}

/// 64 cards expiring at once leave one line per conversation, and the next
/// turn is told once, naming at most five.
#[test]
fn many_expired_cards_leave_one_line_per_conversation() {
    let mut cards: Vec<(Option<String>, String)> =
        (1..=63).map(|i| (None, format!("Push {i}"))).collect();
    cards.push((Some("second".into()), "Send the email".into()));
    let (lines, told) = expiry::expired_notes(&cards);
    assert_eq!(lines.len(), 2);
    assert_eq!(lines[0].0, None);
    assert!(lines[0].1.starts_with(
        "63 requests expired unanswered. Ask again if you still want any.\n- Push 1\n- Push 2\n"
    ));
    assert_eq!(lines[0].1.lines().count(), 64);
    assert_eq!(
        lines[1],
        (
            Some("second".into()),
            "Expired unanswered: Send the email. Ask again if you still want it.".into()
        )
    );
    assert_eq!(
        told,
        "64 requests expired unanswered: Push 1 · Push 2 · Push 3 · Push 4 · Push 5 and 59 more. Ask again if you still want any."
    );
    let (_, one) = expiry::expired_notes(&cards[..1]);
    assert_eq!(
        one,
        "Expired unanswered: Push 1. Ask again if you still want it."
    );
}
