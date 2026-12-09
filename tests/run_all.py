"""Runs every browser test against the local fake database and prints a summary.
   Usage:  python3 tests/run_all.py            (all tests)
           python3 tests/run_all.py core hosts (only files whose name contains these words)"""
import glob, os, subprocess, sys, re
HERE = os.path.dirname(os.path.abspath(__file__))
files = sorted(f for f in glob.glob(os.path.join(HERE, 'test_*.py')) if not sys.argv[1:] or any(w in f for w in sys.argv[1:]))
total_pass = total_fail = 0; bad = []
for f in files:
    name = os.path.basename(f)[:-3]
    out = subprocess.run([sys.executable, f], capture_output=True, text=True, timeout=900).stdout
    p, fl = len(re.findall(r'^PASS', out, re.M)), re.findall(r'^FAIL.*', out, re.M)
    errs = re.search(r'PAGE ERRORS: (.*)', out)
    crashed = p == 0 or (errs and errs.group(1) not in ('[]', ''))
    total_pass += p; total_fail += len(fl)
    print(f'{name:24} {p:4} passed  {len(fl)} failed' + ('  PAGE ERRORS ' + errs.group(1) if errs and errs.group(1) != '[]' else '') + ('  (no checks ran!)' if p == 0 else ''))
    for x in fl: print('    ' + x)
    if fl or crashed: bad.append(name)
print(f'\n{total_pass} passed, {total_fail} failed' + (f'  ->  problems in: {", ".join(bad)}' if bad else ''))
sys.exit(1 if bad else 0)
