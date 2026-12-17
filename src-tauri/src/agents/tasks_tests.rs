use super::*;

const H: i64 = 3_600_000;

fn task(title: &str, from: Option<&str>, created: i64) -> Task {
    new_task(
        title.to_string(),
        if from.is_some() {
            Source::Agent
        } else {
            Source::User
        },
        from.map(|n| AgentRef {
            id: n.to_lowercase(),
            name: n.to_string(),
        }),
        created,
    )
}

fn load(name: &str, role: &str, open: Vec<Task>, now: i64) -> Load {
    let why = overload(&open, now);
    Load {
        agent_id: name.to_lowercase(),
        name: name.into(),
        role: role.into(),
        doing: None,
        stuck: open.iter().filter(|t| t.state == State::Stuck).count(),
        overloaded: why.is_some(),
        overloaded_why: why,
        open,
        recent: vec![],
    }
}

#[test]
fn a_title_is_the_first_sentence_on_one_line() {
    assert_eq!(
        title_of("Update the Apollo budget sheet. Then ping Cade.\nMore."),
        "Update the Apollo budget sheet."
    );
    assert!(title_of(&"x".repeat(400)).chars().count() <= TITLE_CHARS);
    assert_eq!(title_of("  \n  "), "");
}

#[test]
fn the_same_ask_in_other_words_is_alike_and_a_different_one_isnt() {
    assert!(
        likeness(
            "Update Apollo budget sheet for November",
            "please update the Apollo budget sheet"
        ) >= SAME
    );
    assert!(
        likeness(
            "Update Apollo budget sheet",
            "Draft the Fisher Farms launch email"
        ) < 0.2
    );
    assert_eq!(likeness("ok", "ok"), 0.0);
}

#[test]
fn overload_is_a_plain_rule() {
    let now = 100 * H;
    let few: Vec<Task> = (0..2)
        .map(|i| task(&format!("job {i}"), None, now - H))
        .collect();
    assert!(overload(&few, now).is_none());
    let many: Vec<Task> = (0..OVERLOAD_OPEN)
        .map(|i| task(&format!("job {i}"), None, now - H))
        .collect();
    assert!(overload(&many, now).unwrap().contains("10 to do"));
    // One line open over a day with no movement is enough.
    let stale = vec![task("old one", None, now - 30 * H)];
    assert!(overload(&stale, now).unwrap().contains("no movement"));
    // A line that waits on the user is theirs to move.
    let mut waiting = task("waits", None, now - 30 * H);
    waiting.state = State::Waiting;
    assert!(overload(&[waiting], now).is_none());
}

#[test]
fn ages_read_plainly() {
    assert_eq!(age(10 * 60_000), "10m");
    assert_eq!(age(5 * H), "5h");
    assert_eq!(age(72 * H), "3d");
}

#[test]
fn a_nudge_waits_then_stops_after_its_limit() {
    let mut t = task("Send the invoice", Some("Chief of Staff"), 0);
    assert!(!due_chase(&t, CHASE_AFTER_MS - 1));
    assert!(due_chase(&t, CHASE_AFTER_MS));
    t.chased = 1;
    t.last_chased_at = CHASE_AFTER_MS;
    // Chased at most once a day.
    assert!(!due_chase(&t, 2 * CHASE_AFTER_MS));
    assert!(due_chase(&t, CHASE_AFTER_MS + CHASE_AGAIN_MS));
    t.chased = MAX_CHASES;
    assert!(!due_chase(&t, 10 * CHASE_AFTER_MS));
    assert!(out_of_nudges(&t, t.last_chased_at + CHASE_AGAIN_MS));
    t.state = State::Waiting;
    assert!(!due_chase(&t, 100 * H));
}

#[test]
fn the_users_own_asks_wait_longer() {
    let t = task("Follow up with Wade", None, 0);
    assert!(!due_chase(&t, CHASE_AFTER_MS));
    assert!(due_chase(&t, CHASE_USER_AFTER_MS));
}

#[test]
fn the_board_names_jobs_load_and_whos_free() {
    let now = 50 * H;
    let busy = load(
        "Apollo PM",
        "Runs the Apollo project plan",
        (0..10)
            .map(|i| task(&format!("task {i} apollo"), Some("Chief"), now - 5 * H))
            .collect(),
        now,
    );
    let light = load(
        "Apollo Finances",
        "Keeps Apollo's budget",
        vec![task("Reconcile October", None, now - H)],
        now,
    );
    let free = load("Voice", "Writes as the user", vec![], now);
    let text = board(&[busy, light, free], now).unwrap();
    assert!(text.contains("Apollo PM (Runs the Apollo project plan): 10 open"));
    assert!(text.contains("OVERLOADED"));
    assert!(text.contains("Apollo Finances (Keeps Apollo's budget): 1 open"));
    assert!(text.contains("Nothing open: Voice."));
    assert!(text.chars().count() <= BOARD_CAP + 300);
}

#[test]
fn one_line_is_doing_at_a_time_and_a_drop_needs_a_reason() {
    let a = task("one", None, 0);
    let b = task("two", None, 0);
    let mut tasks = [a, b];
    tasks[0].state = State::Doing;
    // The pure part of `set`: promoting another demotes the first.
    for other in tasks.iter_mut().filter(|t| t.state == State::Doing) {
        other.state = State::Next;
    }
    tasks[1].state = State::Doing;
    assert_eq!(tasks.iter().filter(|t| t.state == State::Doing).count(), 1);
}

#[test]
fn tasks_are_kept_one_json_line_each() {
    let t = task("A line", Some("Chief"), 5);
    let line = serde_json::to_string(&t).unwrap();
    assert!(!line.contains('\n'));
    let back: Task = serde_json::from_str(&line).unwrap();
    assert_eq!(back, t);
    assert!(line.contains("\"state\":\"next\""));
}

#[test]
fn an_empty_board_says_nothing() {
    assert!(board(&[load("Voice", "x", vec![], 0)], 0).is_none());
}

#[test]
fn an_agents_own_list_is_in_its_briefing_and_bounded() {
    assert!(own_section(&[], 0).is_none());
    let many: Vec<Task> = (0..40)
        .map(|i| {
            task(
                &format!("an ask number {i} with some words in it"),
                Some("Chief"),
                0,
            )
        })
        .collect();
    let s = own_section(&many, 3 * H).unwrap();
    assert!(s.contains("from Chief"));
    assert!(s.contains("3h ago"));
    assert!(s.chars().count() <= OWN_CAP + 120);
    assert!(s.contains("…more"));
}

#[test]
fn finished_tasks_age_out_and_the_list_is_bounded() {
    let now = 10 * 24 * H;
    let mut old = task("old", None, 0);
    old.state = State::Done;
    old.updated_at = 0;
    let mut tasks = vec![old, task("open one", None, 0)];
    prune(&mut tasks, now);
    assert_eq!(tasks.len(), 1);
    let mut lots: Vec<Task> = (0..KEEP + 10)
        .map(|i| {
            let mut t = task(&format!("t{i}"), None, now);
            t.state = State::Done;
            t.updated_at = now - i as i64;
            t
        })
        .collect();
    prune(&mut lots, now);
    assert_eq!(lots.len(), KEEP);
}

#[test]
fn an_assignment_is_refused_for_yourself_outside_text_a_long_chain_and_a_full_list() {
    let ok = |outside, hop, n| check_assign("mail", "lead", "Lead Gen", outside, hop, n);
    assert!(ok(false, true, 0).is_ok());
    assert!(ok(false, true, MAX_ASSIGNED - 1).is_ok());
    assert!(ok(true, true, 0).unwrap_err().contains("outside"));
    assert!(ok(false, false, 0).unwrap_err().contains("too long"));
    assert!(ok(false, true, MAX_ASSIGNED)
        .unwrap_err()
        .contains("Lead Gen"));
    assert!(check_assign("a", "a", "A", false, true, 0)
        .unwrap_err()
        .contains("task_add"));
}

#[test]
fn the_assignees_chat_gets_one_centred_line_naming_who_and_what() {
    assert_eq!(
        assigned_line("Mail", "Lead Gen", "Chase the Globex invoice. Then log it."),
        "Mail added a task for Lead Gen · Chase the Globex invoice."
    );
}

#[test]
fn handing_back_reaches_the_assigner_only_for_a_teammates_line() {
    let mut theirs = task("Chase the Globex invoice", Some("Mail"), 0);
    theirs.source = Source::Assigned;
    let body = hand_back_body(&theirs, "dropped", "Globex isn't a client of ours.").unwrap();
    assert!(body.starts_with("Handed back: \"Chase the Globex invoice\" — dropped."));
    assert!(body.ends_with("Globex isn't a client of ours."));
    assert!(hand_back_body(&theirs, "waiting", "needs the PO number")
        .unwrap()
        .contains("waiting on the user"));
    // Done, doing and next aren't a hand-back, and the user's own lines have no assigner.
    for s in ["done", "doing", "next"] {
        assert!(hand_back_body(&theirs, s, "x").is_none());
    }
    assert!(hand_back_body(&task("mine", None, 0), "dropped", "x").is_none());
}

#[test]
fn the_header_line_counts_once_and_hides_when_there_is_nothing() {
    assert!(counts(&[], None).is_none());
    let mut doing = task("Drafting intros", None, 0);
    doing.state = State::Doing;
    let mut waits = task("Pick a date", None, 0);
    waits.state = State::Waiting;
    let mut stuck = task("Chase", Some("Mail"), 0);
    stuck.state = State::Stuck;
    let open = vec![
        doing,
        task("a", None, 0),
        task("b", Some("Mail"), 0),
        stuck,
        waits,
    ];
    let c = counts(&open, None).unwrap();
    assert_eq!(
        c,
        Counts {
            for_agent: None,
            doing: Some("Drafting intros".into()),
            to_do: 3,
            waits: 1
        }
    );
    // A running turn's own status wins as the words.
    assert_eq!(
        counts(&open, Some("Reading the inbox"))
            .unwrap()
            .doing
            .as_deref(),
        Some("Reading the inbox")
    );
    // Working with nothing on the list still shows what it is doing.
    let idle = counts(&[], Some("Reading the inbox")).unwrap();
    assert_eq!((idle.to_do, idle.waits), (0, 0));
    // Serialised as the clients read it.
    let v = serde_json::to_value(&c).unwrap();
    assert_eq!(v["toDo"], 3);
    assert_eq!(v["waits"], 1);
}

#[test]
fn the_assign_tool_is_listed_with_its_schema_and_the_prompt_names_it() {
    let schema = assign_schema();
    let required = schema["required"].as_array().unwrap();
    assert!(required.contains(&serde_json::json!("agent")));
    assert!(required.contains(&serde_json::json!("title")));
    assert!(ASSIGN_DESCRIPTION.contains("aren't woken"));
}

#[test]
fn a_line_carries_a_version_and_an_old_one_reads_as_one() {
    let mut t = task("A line", None, 0);
    assert_eq!(t.version, 1);
    t.bump();
    assert_eq!(t.current_version(), 2);
    // A line written before versions existed.
    let old =
        r#"{"id":"x1","title":"Old","source":"user","state":"next","createdAt":1,"updatedAt":1}"#;
    let t: Task = serde_json::from_str(old).unwrap();
    assert_eq!((t.version, t.current_version()), (0, 1));
    assert!(t.asked_msg.is_none() && t.delivered_msg.is_none() && !t.seen && !t.archived);
    // The links and version are kept in the file.
    let mut linked = task("Linked", None, 0);
    linked.asked_msg = Some("m1".into());
    linked.delivered_msg = Some("m2".into());
    let line = serde_json::to_string(&linked).unwrap();
    assert!(
        line.contains("\"askedMsg\":\"m1\"")
            && line.contains("\"deliveredMsg\":\"m2\"")
            && line.contains("\"version\":1")
    );
    assert_eq!(serde_json::from_str::<Task>(&line).unwrap(), linked);
}

#[test]
fn a_stale_update_is_told_the_current_version() {
    let mut t = task("A line", None, 0);
    t.bump();
    t.id = "ab12cd34".into();
    let said = stale_text(&t, 1);
    assert!(
        said.contains("ab12cd34") && said.contains("version 2") && said.contains("you had 1"),
        "{said}"
    );
    // The tool says the line's version, and takes it back.
    assert!(update_schema()["properties"]["version"].is_object());
}

#[test]
fn answering_an_agent_closes_its_asks_never_the_lines_it_assigned() {
    let ask = task("Draft the intro", Some("Mail"), 0);
    let mut assigned = task("Chase the Globex invoice", Some("Mail"), 0);
    assigned.source = Source::Assigned;
    assert!(settles(&ask, "mail"));
    assert!(!settles(&assigned, "mail"));
    assert!(!settles(&task("mine", None, 0), "mail"));
    let mut done = ask.clone();
    done.state = State::Done;
    assert!(!settles(&done, "mail"));
}

#[test]
fn an_assignment_never_merges_into_an_ask_and_the_cap_counts_only_assignments() {
    let mut list: Vec<Task> = vec![];
    let from = |n: &str| {
        Some(AgentRef {
            id: n.to_lowercase(),
            name: n.into(),
        })
    };
    let (ask, _) = add_in(
        &mut list,
        "Chase the Globex invoice".into(),
        Source::Agent,
        from("Mail"),
        1,
    );
    let (assigned, dup) = add_in(
        &mut list,
        "Chase the Globex invoice".into(),
        Source::Assigned,
        from("Mail"),
        2,
    );
    assert_ne!(ask, assigned);
    assert!(!dup);
    // The same assignment twice is one line.
    let (again, dup) = add_in(
        &mut list,
        "Chase the Globex invoice".into(),
        Source::Assigned,
        from("Mail"),
        3,
    );
    assert_eq!((again, dup), (assigned, true));
    assert_eq!(assigned_in(&list, "mail"), 1);
    // message_agent asks don't use up the 5.
    for job in [
        "Renew the domain registration",
        "Export october expenses spreadsheet",
        "Book dentist appointment thursday",
        "Rotate staging database credentials",
    ] {
        add_in(&mut list, job.into(), Source::Assigned, from("Mail"), 4);
    }
    assert_eq!(assigned_in(&list, "mail"), 5);
    assert!(check_assign(
        "mail",
        "lead",
        "Lead Gen",
        false,
        true,
        assigned_in(&list, "mail")
    )
    .is_err());
}

#[test]
fn a_hand_back_is_sent_once_for_a_real_change_only() {
    let mut t = task("Chase it", Some("Mail"), 0);
    t.source = Source::Assigned;
    assert!(hand_back_body(&t, "waiting", "needs the PO").is_some());
    t.state = State::Waiting;
    assert!(hand_back_body(&t, "waiting", "needs the PO").is_none());
    t.state = State::Dropped;
    assert!(hand_back_body(&t, "dropped", "no").is_none());
    // A message_agent ask is answered by replying, not by a hand-back.
    let mut ask = task("Ask", Some("Mail"), 0);
    ask.source = Source::Agent;
    assert!(hand_back_body(&ask, "dropped", "no").is_none());
}

#[test]
fn finished_lines_the_user_hasnt_seen_are_counted_and_archived_ones_arent() {
    let mut a = task("a", None, 0);
    a.state = State::Done;
    let mut b = a.clone();
    b.seen = true;
    let mut c = a.clone();
    c.archived = true;
    let mut open = task("open", None, 0);
    open.state = State::Next;
    assert_eq!(unseen(&[a, b, c, open]), 1);
    let line = serde_json::to_string(&{
        let mut x = task("x", None, 0);
        x.seen = true;
        x.archived = true;
        x
    })
    .unwrap();
    assert!(line.contains("\"seen\":true") && line.contains("\"archived\":true"));
}

#[test]
fn the_assign_source_is_written_as_assigned() {
    assert_eq!(
        serde_json::to_string(&Source::Assigned).unwrap(),
        "\"assigned\""
    );
}

fn lines(n: usize) -> Vec<Task> {
    (0..n)
        .map(|i| {
            let mut t = task(&format!("line {i}"), None, 100 + i as i64);
            t.id = format!("id{i}");
            t
        })
        .collect()
}

fn order(tasks: &[Task]) -> Vec<String> {
    let mut v: Vec<&Task> = tasks.iter().collect();
    v.sort_by_key(|t| t.created_at);
    v.iter().map(|t| t.id.clone()).collect()
}

#[test]
fn a_line_moves_a_place_up_or_down_within_its_group_and_stops_at_the_ends() {
    let mut l = lines(3);
    assert_eq!(swap_in(&mut l, "id1", true), Ok(true));
    assert_eq!(order(&l), ["id1", "id0", "id2"]);
    assert_eq!(swap_in(&mut l, "id1", true), Ok(false), "already first");
    assert_eq!(swap_in(&mut l, "id2", false), Ok(false), "already last");
    assert_eq!(swap_in(&mut l, "id1", false), Ok(true));
    assert_eq!(order(&l), ["id0", "id1", "id2"]);
    // Both lines that traded places changed, so a stale update on either is refused.
    assert_eq!(l[0].current_version(), 3);
    assert_eq!(l[2].current_version(), 1);
}

#[test]
fn moving_only_trades_with_the_same_group_and_never_a_closed_line() {
    let mut l = lines(4);
    l[1].state = State::Waiting;
    l[3].state = State::Done;
    // id0 and id2 are the Next group; the waiting and done lines are skipped.
    assert_eq!(swap_in(&mut l, "id2", true), Ok(true));
    assert_eq!(order(&l)[..3], ["id2", "id1", "id0"].map(String::from));
    assert!(
        swap_in(&mut l, "id3", true).is_err(),
        "a done line isn't reordered"
    );
    assert!(swap_in(&mut l, "nope", true).is_err());
    // A waiting line alone in its group has nowhere to go.
    assert_eq!(swap_in(&mut l, "id1", true), Ok(false));
}

#[test]
fn lines_made_in_the_same_millisecond_still_move() {
    let mut l = lines(3);
    for t in &mut l {
        t.created_at = 500;
    }
    // Order among equals is the list's own; moving the last up must put it before the middle one.
    assert_eq!(swap_in(&mut l, "id2", true), Ok(true));
    let o = order(&l);
    assert!(
        o.iter().position(|x| x == "id2") < o.iter().position(|x| x == "id1"),
        "{o:?}"
    );
}

fn chief_ref() -> AgentRef {
    AgentRef {
        id: "chief of staff".into(),
        name: "Chief of Staff".into(),
    }
}

/// This Mac's Chief, 16 Dec: 83 open lines, all its own asks from the user,
/// none ever chased. The oldest due line can't be nudged (the Chief would be
/// nudging itself), and it used to stop the whole list. Now it is passed
/// over and a teammate's ask behind it is chased.
#[test]
fn an_undeliverable_oldest_line_doesnt_block_the_list() {
    let chief = chief_ref();
    let own = task("Seed prod", None, 0);
    let from_mail = task("Send Globex's invoice", Some("Mail"), H);
    let open = vec![own, from_mail];
    let now = CHASE_USER_AFTER_MS + 2 * H;
    let (sender, lines) = pick_chase(&open, &chief.id, Some(&chief), now).expect("one nudge");
    assert_eq!(sender.name, "Mail");
    assert_eq!(lines.len(), 1);
    assert_eq!(lines[0].title, "Send Globex's invoice");
    // Only the Chief's own lines: nothing to nudge, and nothing counted.
    let only_own = vec![task("Seed prod", None, 0)];
    assert!(pick_chase(&only_own, &chief.id, Some(&chief), now).is_none());
}

/// Every line a nudge counts is named in it: the old tick counted all due
/// lines as chased but named only the oldest, so a line could be "marked
/// stuck after two nudges" that no nudge ever mentioned.
#[test]
fn a_nudge_names_every_line_it_counts_from_one_asker() {
    let chief = chief_ref();
    let open: Vec<Task> = (0..5)
        .map(|i| task(&format!("Job {i}"), None, i * 60_000))
        .chain([task("From Mail", Some("Mail"), 0)])
        .collect();
    let now = CHASE_USER_AFTER_MS + H;
    let (sender, lines) = pick_chase(&open, "builder", Some(&chief), now).unwrap();
    assert_eq!(sender.name, "Chief of Staff");
    assert_eq!(lines.len(), NUDGE_LINES);
    let text = nudge_text_for(&lines, now);
    for t in &lines {
        assert!(text.contains(&t.title), "{text}");
    }
    assert!(!text.contains("From Mail"));
    assert!(
        nudge_text_for(&lines[..1], now).starts_with("[Still open on your task list: \"Job 0\"")
    );
}

/// What ran out of nudges is said once, in one line, naming who has what.
#[test]
fn stuck_lines_are_said_once_with_who_has_them() {
    let now = 3 * CHASE_AGAIN_MS;
    assert_eq!(stuck_line(&[], now), None);
    let one = stuck_line(
        &[(
            "Mogbot Builder".into(),
            task("After Tuesday's release: wrangler 4", None, 0),
        )],
        now,
    )
    .unwrap();
    assert!(one.starts_with("Still not done after two nudges, so marked stuck: Mogbot Builder: \"After Tuesday's release: wrangler 4\" (3d)"), "{one}");
    let many: Vec<(String, Task)> = (0..7)
        .map(|i| (format!("Agent {i}"), task(&format!("Job {i}"), None, 0)))
        .collect();
    let line = stuck_line(&many, now).unwrap();
    assert!(line.starts_with("7 asks still not done"), "{line}");
    assert!(line.contains("Agent 4: \"Job 4\""));
    assert!(!line.contains("Agent 5"));
    assert!(line.contains(" and 2 more."));
}
