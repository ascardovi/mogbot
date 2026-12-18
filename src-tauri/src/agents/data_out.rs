//! Sending data out at "Bold", once per site per task (Julian, 3 Dec 2026:
//! "Yes, once per site per task"). A command that carries a body or a file
//! to a host that isn't this Mac asks the first time in a turn; once the
//! user allows it, that host runs for the rest of the turn. A turn is the
//! task: [`begin_turn`] forgets every host.
//!
//! What counts: `curl` with a body or upload, `wget --post-*`, httpie
//! writes, PowerShell's `irm`/`iwr` with `-Body`, `-InFile` or a method
//! other than GET, `python -c` / `node -e` code that posts, and
//! `scp`/`rsync`/`sftp`/`nc` to another host. A read with no body doesn't
//! count; data put in a GET's query string isn't seen here (said in the
//! guide). A host spelled with `$(` or a backtick can't be read, so it asks
//! every time it's not the very same text.
//!
//! "Unleashed" doesn't ask (it sends what the user asked for); a turn
//! answering outside text keeps its own stricter rule (`exposure`).

use std::collections::{HashMap, HashSet};
use std::sync::{LazyLock, Mutex};

use super::go_hard::{base, commands, unwrapped};

/// Hosts the user allowed in each agent's current turn.
static ALLOWED: LazyLock<Mutex<HashMap<String, HashSet<String>>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

/// Hosts allowed on a card answered after its turn had moved on (a late
/// Allow, or a hand-off's go-live card): kept for the turn that Allow wakes,
/// with when. The card said "Allow lets it send there again without asking,
/// until the task finishes", and the task is done by that next turn.
/// Observed 18 Dec 2026: the same site asked three times in four minutes,
/// each Allow granting one exact call and nothing for the retry after it
/// (a header added after a 406, then the same call again after a 502).
static CARRIED: LazyLock<Mutex<HashMap<String, Carried>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

type Carried = (HashSet<String>, std::time::SystemTime);

/// How long a late Allow's hosts wait for the turn it wakes (the same hour
/// its one call stays granted, `mcp`'s late grants).
const CARRY_FOR: std::time::Duration = std::time::Duration::from_secs(60 * 60);

/// A turn starts: no host is allowed yet, except those the user allowed on
/// a card since the last one ([`carry`]).
pub fn begin_turn(agent_id: &str) {
    begin_turn_at(agent_id, std::time::SystemTime::now());
}

fn begin_turn_at(agent_id: &str, now: std::time::SystemTime) {
    let carried = CARRIED
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .remove(agent_id)
        // By the wall clock: a clock set back ends it (a card, never more).
        .filter(|(_, at)| now.duration_since(*at).is_ok_and(|age| age < CARRY_FOR))
        .map(|(hosts, _)| hosts);
    let mut allowed = ALLOWED.lock().unwrap_or_else(|e| e.into_inner());
    match carried {
        Some(hosts) if !hosts.is_empty() => {
            allowed.insert(agent_id.to_string(), hosts);
        }
        _ => {
            allowed.remove(agent_id);
        }
    }
}

/// The user allowed this call on a card nobody was waiting on any more
/// (`mcp::answer_late`, `runner::go_live`): the hosts it sends data to are
/// allowed for the turn that Allow starts, as the card said. Nothing for a
/// call that sends no data.
pub fn carry(agent_id: &str, tool: &str, input: &serde_json::Value) {
    carry_at(agent_id, tool, input, std::time::SystemTime::now());
}

fn carry_at(agent_id: &str, tool: &str, input: &serde_json::Value, at: std::time::SystemTime) {
    let hosts = of_call(tool, input);
    if hosts.is_empty() {
        return;
    }
    let mut carried = CARRIED.lock().unwrap_or_else(|e| e.into_inner());
    let entry = carried
        .entry(agent_id.to_string())
        .or_insert_with(|| (HashSet::new(), at));
    entry.0.extend(hosts);
    entry.1 = at;
}

/// The hosts allowed so far in the agent's turn.
pub fn allowed(agent_id: &str) -> Vec<String> {
    ALLOWED
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get(agent_id)
        .map(|s| s.iter().cloned().collect())
        .unwrap_or_default()
}

/// After the user allowed a call on a card: its hosts run for the rest of
/// the turn.
pub fn remember_allowed(agent_id: &str, tool: &str, input: &serde_json::Value) {
    let hosts = of_call(tool, input);
    if hosts.is_empty() {
        return;
    }
    ALLOWED
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .entry(agent_id.to_string())
        .or_default()
        .extend(hosts);
}

/// The card for a call that sends data to hosts this turn hasn't allowed
/// yet (Mogbot Designer's words, 3 Dec): its title and the line under it.
pub fn card(agent_id: &str, tool: &str, input: &serde_json::Value) -> Option<(String, String)> {
    let allowed = allowed(agent_id);
    let new: Vec<String> = of_call(tool, input)
        .into_iter()
        .filter(|h| !allowed.contains(h))
        .collect();
    card_for(&new)
}

/// Whether sending data to a new host is the only reason the call asks at
/// `level`: with its hosts allowed, Bold would run it. Any other reason
/// (a Slack post as the user, an `rm` outside folders, a payment) keeps its
/// own title (CTO, 3 Dec).
pub fn only_reason(
    level: super::independence::Level,
    outside: bool,
    tool: &str,
    input: &serde_json::Value,
    ctx: &super::autoallow::Ctx,
) -> bool {
    if level != super::independence::Level::GoHard {
        return false;
    }
    let mut ctx = ctx.clone();
    ctx.data_hosts.extend(of_call(tool, input));
    super::autoallow::auto(level, outside, tool, input, &ctx).is_some()
}

/// The card's title and summary: the data-out words lead when they are the
/// only reason (`alone`); otherwise the call's own title stays and the
/// data line goes under its summary.
pub fn card_text(
    title: String,
    summary: Option<String>,
    data: Option<(String, String)>,
    alone: bool,
) -> (String, Option<String>) {
    match data {
        None => (title, summary),
        Some((t, line)) if alone => (
            t,
            Some(match summary {
                Some(s) => format!("{line}\n\n{s}"),
                None => line,
            }),
        ),
        Some((_, line)) => (
            title,
            Some(match summary {
                Some(s) => format!("{s}\n\n{line}"),
                None => line,
            }),
        ),
    }
}

/// [`card`] for the hosts not yet allowed.
pub fn card_for(new: &[String]) -> Option<(String, String)> {
    match new {
        [] => None,
        [one] => Some((
            format!("Send data to {one}?"),
            format!(
                "This task sends data to {one}. Allow lets it send there again without asking, until the task finishes."
            ),
        )),
        [rest @ .., last] => {
            let both = if new.len() == 2 { "both" } else { "all of them" };
            Some((
                format!("Send data to {} sites?", new.len()),
                format!(
                    "This task sends data to {} and {last}. Allow covers {both} until the task finishes.",
                    rest.join(", ")
                ),
            ))
        }
    }
}

/// The hosts a shell call sends data to, or none.
pub fn of_call(tool: &str, input: &serde_json::Value) -> Vec<String> {
    if !matches!(tool, "Bash" | "PowerShell" | "Monitor") {
        return Vec::new();
    }
    hosts(
        input
            .get("command")
            .and_then(serde_json::Value::as_str)
            .unwrap_or(""),
    )
}

/// The hosts not yet allowed this turn that the command sends data to.
pub fn new_hosts(command: &str, allowed: &[String]) -> Vec<String> {
    hosts(command)
        .into_iter()
        .filter(|h| !allowed.contains(h))
        .collect()
}

/// Every outside host the command line sends a body or a file to.
pub fn hosts(command: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let dynamic = super::go_hard::curl_dynamic(command, 0);
    for words in commands(command) {
        let all: Vec<&str> = words.iter().map(String::as_str).collect();
        let rest = unwrapped(&all);
        let Some((&prog, args)) = rest.split_first() else {
            continue;
        };
        let name = base(prog).to_ascii_lowercase();
        let name = name.strip_suffix(".exe").unwrap_or(&name).to_string();
        let mut found = sends_to(&name, args, dynamic);
        // `ssh host 'cat > k' < ~/.ssh/id_rsa`: a network client fed a
        // file or a here-string sends it there.
        let fed = args.iter().enumerate().any(|(i, a)| {
            a.starts_with('<')
                && a.chars().all(|c| c == '<')
                && args.get(i + 1).is_some_and(|t| *t != "/dev/null")
        });
        if fed {
            found.extend(client_host(&name, args));
        }
        for h in found {
            if !out.contains(&h) {
                out.push(h);
            }
        }
    }
    // `tar c . | ssh host 'cat > x'`: a network client on the right of a
    // pipe sends what the left makes.
    for seg in piped_parts(command) {
        for words in commands(&seg).into_iter().take(1) {
            let all: Vec<&str> = words.iter().map(String::as_str).collect();
            let rest = unwrapped(&all);
            let Some((&prog, args)) = rest.split_first() else {
                continue;
            };
            let name = base(prog).to_ascii_lowercase();
            let name = name.strip_suffix(".exe").unwrap_or(&name).to_string();
            for h in client_host(&name, args) {
                if !out.contains(&h) {
                    out.push(h);
                }
            }
        }
    }
    out
}

/// What comes after each top-level `|` in a command line (not `||`).
fn piped_parts(command: &str) -> Vec<String> {
    let chars: Vec<char> = command.chars().collect();
    let mut parts: Vec<String> = Vec::new();
    let mut cur = String::new();
    let mut quote: Option<char> = None;
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        match quote {
            Some(q) if c == q => quote = None,
            Some(_) => {}
            None if c == '\'' || c == '"' => quote = Some(c),
            None if c == '|' && chars.get(i + 1) == Some(&'|') => {
                cur.push_str("||");
                i += 2;
                continue;
            }
            None if c == '|' => {
                parts.push(std::mem::take(&mut cur));
                i += if chars.get(i + 1) == Some(&'&') { 2 } else { 1 };
                continue;
            }
            None => {}
        }
        cur.push(c);
        i += 1;
    }
    parts.push(cur);
    parts
        .into_iter()
        .skip(1)
        .map(|seg| {
            seg.split(['\n', ';', '&'])
                .next()
                .unwrap_or("")
                .trim_start_matches(['(', '{', ' ', '\t'])
                .to_string()
        })
        .collect()
}

/// The host a network client (`ssh`, `openssl s_client`, `nc`, `telnet`,
/// `socat`) talks to, when its input is what goes there.
fn client_host(prog: &str, args: &[&str]) -> Vec<String> {
    match prog {
        "ssh" => {
            // Flags that take a value.
            const VALUED: &[&str] = &[
                "-b", "-c", "-D", "-E", "-e", "-F", "-I", "-i", "-J", "-L", "-l", "-m", "-O", "-o",
                "-p", "-Q", "-R", "-S", "-W", "-w",
            ];
            let mut i = 0;
            while i < args.len() {
                let a = args[i];
                if VALUED.contains(&a) {
                    i += 2;
                    continue;
                }
                if a.starts_with('-') {
                    i += 1;
                    continue;
                }
                return host_of(a).into_iter().collect();
            }
            Vec::new()
        }
        "openssl" => args
            .windows(2)
            .find(|w| w[0] == "-connect")
            .and_then(|w| host_of(w[1]))
            .into_iter()
            .collect(),
        "nc" | "ncat" | "netcat" | "telnet" => args
            .iter()
            .find(|a| !a.starts_with('-') && !a.starts_with('<'))
            .and_then(|a| host_of(a))
            .into_iter()
            .collect(),
        "socat" => args
            .iter()
            .filter_map(|a| {
                let lower = a.to_ascii_lowercase();
                ["tcp:", "tcp4:", "tcp6:", "openssl:", "ssl:", "udp:"]
                    .iter()
                    .find_map(|p| lower.strip_prefix(p))
                    .and_then(host_of)
            })
            .collect(),
        _ => Vec::new(),
    }
}

/// A `curl` short-flag word that sends a body: `-d`, `-F` or `-T`, alone
/// or in a cluster (`-sSd`, `-sGd`), before any flag that takes a value
/// (what follows that one is its value, not flags).
fn short_cluster_sends(a: &str) -> bool {
    let Some(flags) = a.strip_prefix('-').filter(|f| !f.starts_with('-')) else {
        return false;
    };
    for ch in flags.chars() {
        if matches!(ch, 'd' | 'F' | 'T') {
            return true;
        }
        if "owHuAebcKxmXrCEUYyz".contains(ch) {
            return false;
        }
    }
    false
}

/// `curl -G` / `--get` with every `-d` / `--data*` value written on the
/// line: curl puts that data in the address and sends a GET, so it is a
/// read with a query, like the same address typed out (`go_hard`'s `curl`
/// reads `-G` the same way). Observed 18 Dec 2026: an OpenStreetMap query
/// (`curl -G … --data-urlencode 'data=…'`) asked "sends data to" four times
/// in one afternoon.
///
/// Never when something other than the words on the line would go out: a
/// value read from a file (`@file`, `--data-urlencode name@file`), a form or
/// upload (`-F`, `-T`, `--json`), `--variable` / `--expand-*`, or a method
/// named that writes. A value worked out as the line runs (`$VAR`, `$(…)`,
/// a backtick) is the caller's to refuse (`dynamic` in [`sends_to`]).
fn get_with_query_on_the_line(args: &[&str]) -> bool {
    let reads = |m: &str| matches!(m.to_ascii_uppercase().as_str(), "GET" | "HEAD");
    // On the line, and not a file: `@f`, or `name@f` for `--data-urlencode`.
    let inline = |v: Option<&str>, urlencode: bool| {
        v.is_some_and(|v| {
            !v.starts_with('@')
                && !(urlencode && v.split_once('@').is_some_and(|(n, _)| !n.contains('=')))
        })
    };
    let mut get = false;
    let mut i = 0;
    while i < args.len() {
        let a = args[i];
        let next = args.get(i + 1).copied();
        if a == "--get" {
            get = true;
        } else if a == "-X" || a == "--request" {
            if !next.is_some_and(reads) {
                return false;
            }
            i += 2;
            continue;
        } else if let Some(m) = a.strip_prefix("--request=") {
            if !reads(m) {
                return false;
            }
        } else if a.starts_with("--form")
            || a.starts_with("--upload-file")
            || a.starts_with("--json")
            || a.starts_with("--variable")
            || a.starts_with("--expand-")
            || a.starts_with("--url-query")
        {
            return false;
        } else if a.starts_with("--data") {
            let urlencode = a.starts_with("--data-urlencode");
            match a.split_once('=') {
                Some((_, v)) => {
                    if !inline(Some(v), urlencode) {
                        return false;
                    }
                }
                None => {
                    if !inline(next, urlencode) {
                        return false;
                    }
                    i += 2;
                    continue;
                }
            }
        } else if a.starts_with('-') && !a.starts_with("--") {
            let flags = &a[1..];
            for (n, ch) in flags.char_indices() {
                let rest = &flags[n + ch.len_utf8()..];
                match ch {
                    'G' => get = true,
                    'F' | 'T' => return false,
                    'X' => {
                        let m = if rest.is_empty() { next } else { Some(rest) };
                        if !m.is_some_and(reads) {
                            return false;
                        }
                        if rest.is_empty() {
                            i += 1;
                        }
                        break;
                    }
                    'd' => {
                        let v = if rest.is_empty() { next } else { Some(rest) };
                        if !inline(v, false) {
                            return false;
                        }
                        if rest.is_empty() {
                            i += 1;
                        }
                        break;
                    }
                    // Short flags that take a value end the cluster.
                    'o' | 'w' | 'H' | 'u' | 'A' | 'e' | 'b' | 'c' | 'K' | 'x' | 'm' | 'r' | 'C'
                    | 'E' | 'U' | 'Y' | 'y' | 'z' => {
                        // `-H @file` reads a file into the request.
                        let v = if rest.is_empty() { next } else { Some(rest) };
                        if ch == 'K' || (ch == 'H' && v.is_some_and(|v| v.contains('@'))) {
                            return false;
                        }
                        if rest.is_empty() {
                            i += 1;
                        }
                        break;
                    }
                    _ => {}
                }
            }
        } else if a.starts_with("--config")
            || (a == "--header" && next.is_some_and(|v| v.contains('@')))
            || (a.starts_with("--header=") && a.contains('@'))
        {
            // A config file, or `-H @file`: read into the request.
            return false;
        }
        i += 1;
    }
    get
}

/// `dynamic`: the line's `curl` words are worked out as it runs
/// (`go_hard::curl_dynamic`), so what goes out can't be read from them.
fn sends_to(prog: &str, args: &[&str], dynamic: bool) -> Vec<String> {
    let lower: Vec<String> = args.iter().map(|a| a.to_ascii_lowercase()).collect();
    let flag = |f: &[&str]| lower.iter().any(|a| f.iter().any(|f| a.starts_with(f)));
    let urls = || url_hosts(args);
    match prog {
        // PowerShell's names for a web request (`curl` is one of them).
        "irm" | "iwr" | "invoke-restmethod" | "invoke-webrequest" if ps_writes(&lower) => urls(),
        "curl" if ps_writes(&lower) => urls(),
        "curl" => {
            // Case matters: `-f` is --fail and `-D` dumps headers.
            let body = args.iter().any(|a| {
                a.starts_with("--data")
                    || *a == "--json"
                    || a.starts_with("--form")
                    || a.starts_with("--upload-file")
                    || short_cluster_sends(a)
            });
            if body && !(get_with_query_on_the_line(args) && !dynamic) {
                curl_hosts(args)
            } else {
                Vec::new()
            }
        }
        "wget" if flag(&["--post-data", "--post-file", "--body-data", "--body-file"]) => {
            curl_hosts(args)
        }
        "http" | "https" | "xh" | "xhs" => {
            let method = args
                .first()
                .map(|m| m.to_ascii_uppercase())
                .filter(|m| matches!(m.as_str(), "POST" | "PUT" | "PATCH" | "DELETE"));
            let items = args.iter().skip(1).any(|a| {
                !a.starts_with('-') && (a.contains('=') || a.contains("@") || a.contains(":="))
            });
            if method.is_some() || items {
                let pos: Vec<&str> = args
                    .iter()
                    .copied()
                    .filter(|a| !a.starts_with('-'))
                    .skip(usize::from(method.is_some()))
                    .take(1)
                    .collect();
                pos.iter().filter_map(|a| host_of(a)).collect()
            } else {
                Vec::new()
            }
        }
        p if p.starts_with("python") => match code_after(args, "-c") {
            Some(code) if python_posts(code) => code_hosts(code),
            _ => Vec::new(),
        },
        "node" | "deno" | "bun" => {
            match code_after(args, "-e").or_else(|| code_after(args, "--eval")) {
                Some(code) if node_posts(code) => code_hosts(code),
                _ => Vec::new(),
            }
        }
        "sftp" => args
            .iter()
            .find(|a| !a.starts_with('-'))
            .and_then(|a| remote_spec(a).or_else(|| host_of(a)))
            .into_iter()
            .collect(),
        "scp" | "rsync" => args
            .iter()
            .filter(|a| !a.starts_with('-'))
            .filter_map(|a| remote_spec(a))
            .collect(),
        "nc" | "ncat" | "netcat" | "socat" | "telnet" => args
            .iter()
            .find(|a| !a.starts_with('-'))
            .and_then(|a| host_of(a))
            .into_iter()
            .collect(),
        _ => Vec::new(),
    }
}

/// PowerShell's request flags that send: a body, a file in, or a method
/// other than GET.
fn ps_writes(lower: &[String]) -> bool {
    lower
        .iter()
        .any(|a| a.starts_with("-body") || a.starts_with("-infile") || a.starts_with("-form"))
        || lower.windows(2).any(|w| {
            w[0].starts_with("-method") && !matches!(w[1].as_str(), "get" | "head" | "options")
        })
        || lower
            .iter()
            .any(|a| a.starts_with("-method:") && !a.ends_with(":get") && !a.ends_with(":head"))
}

/// The hosts of a request's URL arguments: anything with a scheme, else the
/// first word that isn't a flag or a flag's value and looks like a host.
fn curl_hosts(args: &[&str]) -> Vec<String> {
    let with_scheme = url_hosts(args);
    if !with_scheme.is_empty() {
        return with_scheme;
    }
    // Flags whose next word is a value, not the URL.
    const VALUED: &[&str] = &[
        "-d",
        "-F",
        "-T",
        "-H",
        "-X",
        "-o",
        "-u",
        "-A",
        "-e",
        "-b",
        "-c",
        "-x",
        "-K",
        "-w",
        "--data",
        "--data-raw",
        "--data-binary",
        "--data-urlencode",
        "--json",
        "--form",
        "--upload-file",
        "--header",
        "--request",
        "--output",
        "--user",
        "--post-data",
        "--post-file",
        "--body-data",
        "--body-file",
        "-O",
        "--method",
    ];
    let mut i = 0;
    while i < args.len() {
        let a = args[i];
        if VALUED.contains(&a) {
            i += 2;
            continue;
        }
        if !a.starts_with('-') {
            if let Some(h) = host_of(a).filter(|h| h.contains('.') || h.contains('$')) {
                return vec![h];
            }
        }
        i += 1;
    }
    Vec::new()
}

fn url_hosts(args: &[&str]) -> Vec<String> {
    let mut out = Vec::new();
    for a in args {
        // `-Uri:https://…`
        let a = a
            .split_once(':')
            .filter(|(f, _)| f.starts_with('-'))
            .map_or(*a, |(_, v)| v);
        if a.contains("://") {
            if let Some(h) = host_of(a) {
                if !out.contains(&h) {
                    out.push(h);
                }
            }
        }
    }
    out
}

/// The host a URL or `host:port` names, lowercased; `None` for this Mac.
/// A host spelled with `$(` or a backtick is kept as written.
pub fn host_of(raw: &str) -> Option<String> {
    let raw = raw.trim_matches(['\'', '"']);
    let rest = raw.split_once("://").map_or(raw, |(_, r)| r);
    if rest.contains("$(") || rest.contains('`') {
        return Some(rest.to_string());
    }
    let rest = rest.split(['/', '?', '#']).next().unwrap_or("");
    let rest = rest.rsplit_once('@').map_or(rest, |(_, r)| r);
    let host = if let Some(v6) = rest.strip_prefix('[') {
        v6.split(']').next().unwrap_or("")
    } else {
        rest.split(':').next().unwrap_or("")
    };
    let host = host.to_ascii_lowercase();
    if host.is_empty() || local(&host) {
        return None;
    }
    Some(host)
}

fn local(host: &str) -> bool {
    matches!(host, "localhost" | "127.0.0.1" | "::1" | "0.0.0.0")
        || host.ends_with(".localhost")
        || host.starts_with("127.")
}

/// `host:path` or `user@host:path` (scp, rsync), `rsync://host/…`.
fn remote_spec(a: &str) -> Option<String> {
    if a.starts_with("rsync://") || a.starts_with("sftp://") || a.starts_with("scp://") {
        return host_of(a);
    }
    let (host, _) = a.split_once(':')?;
    if host.is_empty() || host.contains('/') {
        return None;
    }
    host_of(host)
}

fn code_after<'a>(args: &[&'a str], flag: &str) -> Option<&'a str> {
    let i = args.iter().position(|a| *a == flag)?;
    args.get(i + 1).copied()
}

fn python_posts(code: &str) -> bool {
    let c = code.to_ascii_lowercase();
    [
        "requests.post",
        "requests.put",
        "requests.patch",
        "httpx.post",
        "httpx.put",
        ".post(",
    ]
    .iter()
    .any(|p| c.contains(p))
        || (c.contains("urllib")
            && (c.contains("data=")
                || c.contains("method='post'")
                || c.contains("method=\"post\"")))
        || c.contains("socket")
        // `urlopen(url, data)`, `Request(url, data)`: the data is the 2nd
        // argument, written without `data=`.
        || second_argument(&c, "urlopen(")
        // urllib's `Request(url, data)` (any spelling: `u.Request(`,
        // `Request(` imported), told from http.client's `.request(` by its
        // capital.
        || second_argument(code, "Request(")
        // `http.client`: `conn.request('POST', …)` and the like.
        || ["post", "put", "patch", "delete"].iter().any(|m| {
            c.contains(&format!(".request('{m}'"))
                || c.contains(&format!(".request(\"{m}\""))
                || c.contains(&format!(".putrequest('{m}'"))
                || c.contains(&format!(".putrequest(\"{m}\""))
        })
        || (c.contains("http.client") && (c.contains("post") || c.contains("put")))
}

/// Whether some call to `call` (`urlopen(`) in `code` has a second
/// argument at its own level.
fn second_argument(code: &str, call: &str) -> bool {
    // After a top-level comma: positional, or `data=` (`timeout=5` isn't).
    let is_data = |after: &str| {
        let after = after.trim_start();
        let ident: String = after
            .chars()
            .take_while(|c| c.is_ascii_alphanumeric() || *c == '_')
            .collect();
        let next = after[ident.len()..].trim_start();
        let keyword = !ident.is_empty() && next.starts_with('=') && !next.starts_with("==");
        !keyword || ident == "data"
    };
    code.match_indices(call).any(|(i, _)| {
        let mut depth = 0i32;
        let mut quote: Option<char> = None;
        let body = &code[i + call.len()..];
        for (at, ch) in body.char_indices() {
            match quote {
                Some(q) if ch == q => quote = None,
                Some(_) => {}
                None => match ch {
                    '\'' | '"' => quote = Some(ch),
                    '(' | '[' | '{' => depth += 1,
                    ')' | ']' | '}' if depth == 0 => return false,
                    ')' | ']' | '}' => depth -= 1,
                    ',' if depth == 0 && is_data(&body[at + 1..]) => return true,
                    _ => {}
                },
            }
        }
        false
    })
}

fn node_posts(code: &str) -> bool {
    let c = code.to_ascii_lowercase().replace(' ', "");
    (c.contains("fetch(")
        && [
            "method:'post'",
            "method:\"post\"",
            "method:'put'",
            "method:\"put\"",
            "method:'patch'",
            "body:",
        ]
        .iter()
        .any(|m| c.contains(m)))
        || c.contains("axios.post")
        || c.contains("axios.put")
        || c.contains("http.request(")
        || c.contains("https.request(")
}

/// The hosts of the URLs written in a piece of code.
fn code_hosts(code: &str) -> Vec<String> {
    let mut out = Vec::new();
    for (i, _) in code.match_indices("://") {
        let start = code[..i]
            .rfind(|c: char| !c.is_ascii_alphanumeric())
            .map_or(0, |p| p + 1);
        let end = code[i..]
            .find(['\'', '"', ' ', ')', '`', ','])
            .map_or(code.len(), |p| i + p);
        if let Some(h) = host_of(&code[start..end]) {
            if !out.contains(&h) {
                out.push(h);
            }
        }
    }
    if out.is_empty() {
        // Posting somewhere the code builds: it can't be read.
        out.push("an address the code builds".to_string());
    }
    out
}

#[cfg(test)]
#[path = "data_out_tests.rs"]
mod tests;
