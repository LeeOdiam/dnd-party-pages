"""Runs the browser tests in parallel and prints a summary.

  python3 tests/run_all.py                  everything
  python3 tests/run_all.py systems hosts    only files whose name contains one of these words
  python3 tests/run_all.py --quick systems  the core test plus the files named (for day-to-day work)
  python3 tests/run_all.py -j 2             use 2 workers (default: up to 8, one per CPU core)

Each worker has its own fake database and web server (on its own ports) and its own Chrome,
and every test file gets a fresh database, so files can't affect each other."""
import argparse, contextlib, glob, io, multiprocessing as mp, os, re, runpy, sys, time, traceback

HERE = os.path.dirname(os.path.abspath(__file__))
# rough relative run times: the slowest files start first
WEIGHT = {"test_dice": 10, "test_death_saves": 10, "test_extras": 10, "test_game_daggerheart_spotlight": 8, "test_core": 6}


def _init(slots):
    os.environ["PQ_WORKER"] = str(slots.get())
    os.environ["PQ_RUNNER"] = "1"
    sys.path.insert(0, HERE)
    import harness
    mp.util.Finalize(None, harness.shutdown, exitpriority=10)


def _run(path):
    import harness
    name = os.path.basename(path)[:-3]
    buf, t0 = io.StringIO(), time.time()
    with contextlib.redirect_stdout(buf):
        try:
            harness.begin(name)
            runpy.run_path(path, run_name="__test__")
        except Exception:
            print("CRASH " + traceback.format_exc())
        finally:
            try: harness.end()
            except Exception: print("CRASH in cleanup " + traceback.format_exc())
    return name, buf.getvalue(), time.time() - t0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("words", nargs="*")
    ap.add_argument("--quick", action="store_true", help="also run test_core; meant for quick checks")
    ap.add_argument("-j", type=int, default=min(8, os.cpu_count() or 2))
    a = ap.parse_args()
    files = sorted(glob.glob(os.path.join(HERE, "test_*.py")))
    if a.words or a.quick:
        files = [f for f in files if any(w in os.path.basename(f) for w in a.words) or (a.quick and f.endswith("test_core.py"))]
    files.sort(key=lambda f: -WEIGHT.get(os.path.basename(f)[:-3], 1))
    jobs = max(1, min(a.j, len(files)))
    t0 = time.time()
    ctx = mp.get_context("spawn")
    slots = ctx.Queue()
    for i in range(jobs): slots.put(i)
    total_pass = total_fail = 0; bad = []
    with ctx.Pool(jobs, initializer=_init, initargs=(slots,)) as pool:
        results = sorted(pool.imap_unordered(_run, files), key=lambda r: r[0])
        pool.close(); pool.join()
    for name, out, secs in results:
        p = len(re.findall(r"^PASS", out, re.M)); fl = re.findall(r"^FAIL.*", out, re.M)
        errs = re.search(r"PAGE ERRORS: (.*)", out)
        crash = "CRASH" in out
        page_errs = errs and errs.group(1) not in ("[]", "")
        total_pass += p; total_fail += len(fl)
        print(f"{name:34} {p:4} passed  {len(fl)} failed  {secs:5.1f}s" + ("  PAGE ERRORS " + errs.group(1) if page_errs else "") + ("  (no checks ran!)" if p == 0 else ""))
        for x in fl: print("    " + x)
        if crash: print("    " + out[out.index("CRASH"):].strip().replace("\n", "\n    "))
        if fl or crash or page_errs or p == 0: bad.append(name)
    print(f"\n{total_pass} passed, {total_fail} failed in {time.time() - t0:.0f}s ({jobs} workers)" + (f"  ->  problems in: {', '.join(bad)}" if bad else ""))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
