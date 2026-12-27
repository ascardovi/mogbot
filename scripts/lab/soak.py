#!/usr/bin/env python3
"""Run every fake-engine scenario on its own, several times over.

Each run gets a fresh process, so a fresh throwaway HOME: a scenario can't fail
because of what an earlier one left behind. The table separates what always
fails (an outdated test or a bug) from what fails sometimes (a race).

    python3 scripts/lab/soak.py <agents_fake binary> [rounds] [scenario ...]
"""
import json, os, re, subprocess, sys, time

SOURCE = "src-tauri/examples/agents_fake/main.rs"
OPT_IN = {"opencode-real", "real-blocks", "real-chief"}
LIMIT = 330


def scenarios():
    text = open(SOURCE).read()
    block = re.search(r"const ALL: &\[&str\] = &\[(.*?)\];", text, re.S).group(1)
    return [s for s in re.findall(r'"([a-z0-9-]+)"', block) if s not in OPT_IN]


def once(binary, name):
    start = time.time()
    try:
        done = subprocess.run([binary, name], capture_output=True, text=True, timeout=LIMIT)
        out = done.stdout + done.stderr
        line = next((l for l in out.splitlines() if re.match(rf"(PASS|FAIL)\s+{re.escape(name)}\s", l)), "")
        ok = line.startswith("PASS") and done.returncode == 0
        why = "" if ok else re.sub(r"^FAIL\s+\S+\s+[\d.]+s\s*", "", line) or f"exit {done.returncode}: {out[-300:]}"
    except subprocess.TimeoutExpired:
        ok, why = False, f"no result within {LIMIT}s"
    return {"ok": ok, "why": " ".join(why.split())[:300], "seconds": round(time.time() - start, 1)}


def main():
    binary = os.path.abspath(sys.argv[1])
    rounds = int(sys.argv[2]) if len(sys.argv) > 2 else 3
    names = sys.argv[3:] or scenarios()
    runs = {n: [] for n in names}
    for r in range(rounds):
        for n in names:
            result = once(binary, n)
            runs[n].append(result)
            print(f"{r + 1}/{rounds} {'PASS' if result['ok'] else 'FAIL'} {n} {result['seconds']}s {result['why']}", flush=True)
    kind = lambda rs: "passes" if all(x["ok"] for x in rs) else "sometimes" if any(x["ok"] for x in rs) else "fails"
    kinds = {n: kind(rs) for n, rs in runs.items()}
    count = lambda k: sum(v == k for v in kinds.values())
    lines = [f"## {count('passes')} of {len(names)} scenarios pass every time ({rounds} rounds, each on its own)", "",
             f"Always fail: {count('fails')}. Fail sometimes: {count('sometimes')}.", "", "| Scenario | Result | Why |", "| --- | --- | --- |"]
    for n in sorted(names, key=lambda n: ("fails", "sometimes", "passes").index(kinds[n])):
        if kinds[n] != "passes":
            why = next(x["why"] for x in runs[n] if not x["ok"]).replace("|", "\\|")
            lines.append(f"| {n} | {kinds[n]} ({sum(x['ok'] for x in runs[n])}/{rounds}) | {why} |")
    report = "\n".join(lines) + "\n"
    print(report)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        open(os.environ["GITHUB_STEP_SUMMARY"], "a").write(report)
    json.dump(runs, open("soak.json", "w"), indent=1)
    # Red when any scenario failed, so a green tick never hides "0 of 48"
    # (a Linux run without a display passed while every scenario failed).
    if count("passes") != len(names):
        sys.exit(1)


main()
