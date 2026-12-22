#!/usr/bin/env python3
"""The long unattended run (`examples/agents_fake/marathon.rs`), for hours.

    python3 scripts/lab/marathon.py <agents_fake binary> steady|kills <minutes> [seed]

steady: one Mogbot open the whole time, so what only builds up shows (memory,
        open files, leftover engine processes).
kills:  the app is killed at a random moment every 1 to 6 minutes and opened
        again on the same home, as after a crash.

Every broken rule is counted by kind in the report. Exit 1 when any was.
"""
import collections, json, os, random, shutil, signal, subprocess, sys, tempfile, time

binary, mode, minutes = os.path.abspath(sys.argv[1]), sys.argv[2], float(sys.argv[3])
seed = int(sys.argv[4]) if len(sys.argv) > 4 else random.randrange(1, 10**6)
rng = random.Random(seed)
home = tempfile.mkdtemp(prefix="marathon-")
end = time.time() + minutes * 60
out = open("marathon.log", "w")
trouble = []


def say(line):
    print(line, flush=True)
    out.write(line + "\n")
    out.flush()


def engines():
    lines = subprocess.run(["ps", "-axo", "pid=,command="], capture_output=True, text=True).stdout
    return [int(l.split()[0]) for l in lines.splitlines() if home in l and str(os.getpid()) != l.split()[0]]


def one_life(life, secs, kill_after):
    env = dict(os.environ, AGENTS_FAKE_HOME=home, AGENTS_FAKE_KEEP="1", MARATHON_LIFE=str(life),
               MARATHON_SEED=str(seed), MARATHON_SECS=str(int(secs)), RUST_BACKTRACE="1")
    start = time.time()
    with open("app.log", "a") as log:
        app = subprocess.Popen([binary, "marathon"], stdout=log, stderr=subprocess.STDOUT, env=env)
        try:
            code = app.wait(timeout=kill_after if kill_after else secs + 900)
        except subprocess.TimeoutExpired:
            app.send_signal(signal.SIGKILL)
            app.wait()
            if kill_after:
                # A bug on purpose: what waited is gone, as if never written.
                if os.environ.get("MARATHON_PLANT") == "forget":
                    for folder, _, files in os.walk(home):
                        for f in {"inbox.json", "turn.json"} & set(files):
                            os.remove(os.path.join(folder, f))
                return "killed"
            trouble.append(f"life {life}: still going {int(time.time() - start - secs)}s past its end")
            return "hung"
    if code != 0:
        trouble.append(f"life {life}: ended by itself with {code} after {int(time.time() - start)}s")
    return f"ended ({code})"


say(f"{mode}, {minutes:g} minutes, seed {seed}")
lives = 0
if mode == "steady":
    lives = 1
    say("life 1 " + one_life(1, minutes * 60, None))
else:
    while time.time() < end - 60:
        lives += 1
        after = rng.uniform(*map(float, os.environ.get("MARATHON_KILL", "60 360").split()))
        say(f"life {lives} {one_life(lives, 3600, after)} at {after:.0f}s")
    # The last one closes by itself: what the last kill left is checked too.
    lives += 1
    say(f"life {lives} " + one_life(lives, 60, None))

def parsed(line):
    # A kill can cut the last line in half.
    try:
        return json.loads(line)
    except ValueError:
        return None


entries = [e for e in map(parsed, open(os.path.join(home, "marathon.jsonl"))) if e]
steps, bad = collections.Counter(), collections.defaultdict(list)
for e in entries:
    if "end" in e:
        steps[e["step"]] += 1
    if "broke" in e:
        bad[e["broke"]].append(e)
size = [e for e in entries if "memory_kb" in e]
report = [f"## Long run, {mode}: {sum(steps.values())} steps in {minutes:g} minutes", "",
          f"Seed {seed}, opened {lives} times. Broken rules: {sum(map(len, bad.values())) + len(trouble)}.", ""]
report += [f"- {t}" for t in trouble]
if bad:
    report += ["| Rule | Times | In | First |", "| --- | --- | --- | --- |"]
    for rule, es in sorted(bad.items(), key=lambda x: -len(x[1])):
        where = collections.Counter(e["step"].split()[0] for e in es)
        why = es[0]["why"].replace("|", "\\|").replace("\n", " ")[:220]
        report.append(f"| {rule} | {len(es)} | {', '.join(f'{k} {v}' for k, v in where.most_common(4))} | {es[0]['step']}: {why} |")
if len(size) > 2:
    report += ["", "| Hour | Memory (MB) | Open files | Engines |", "| --- | --- | --- | --- |"]
    if mode == "steady":
        for i in sorted({round(k * (len(size) - 1) / 8) for k in range(9)}):
            e = size[i]
            report.append(f"| {(e['at'] - size[0]['at']) / 3.6e6:.1f} | {e['memory_kb'] / 1024:.0f} | {e['files']} | {e['engines']} |")
report += ["", "Steps: " + ", ".join(f"{k} {v}" for k, v in steps.most_common())]
text = "\n".join(report) + "\n"
say(text)
if os.environ.get("GITHUB_STEP_SUMMARY"):
    open(os.environ["GITHUB_STEP_SUMMARY"], "a").write(text)
for f in ("marathon.jsonl", "fake-engine.jsonl"):
    shutil.copy(os.path.join(home, f), f)
for p in engines():
    try:
        os.kill(p, signal.SIGKILL)
    except OSError:
        pass
shutil.rmtree(home, ignore_errors=True)
sys.exit(1 if bad or trouble else 0)
