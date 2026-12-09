"""pytest support: every tests/test_*.py file is one test.

  pytest                 run everything, one file at a time
  pytest -n 8            run 8 files at a time (needs: pip install pytest-xdist)
  pytest -k daggerheart  only files whose name matches

For each file, pytest starts a fresh fake database, runs the file, and fails the test if any check
printed FAIL, the page had JavaScript errors, or the file crashed. The failed checks are listed in
the report. Each xdist worker uses its own ports, its own web server and its own Chrome."""
import contextlib, io, os, re, runpy, sys

import pytest

HERE = os.path.dirname(os.path.abspath(__file__))
# must be set before harness is imported: xdist worker "gw3" uses ports 9203 / 8084
_w = os.environ.get("PYTEST_XDIST_WORKER", "gw0")
os.environ["PQ_WORKER"] = str(int(re.sub(r"\D", "", _w) or 0))
os.environ["PQ_RUNNER"] = "1"
sys.path.insert(0, HERE)


class ChecksFailed(Exception):
    pass


def pytest_collect_file(parent, file_path):
    if file_path.parent == parent.session.path.joinpath("tests") or str(file_path.parent) == HERE:
        if file_path.name.startswith("test_") and file_path.suffix == ".py":
            return ScriptFile.from_parent(parent, path=file_path)


class ScriptFile(pytest.File):
    def collect(self):
        yield ScriptItem.from_parent(self, name=self.path.stem)


class ScriptItem(pytest.Item):
    def runtest(self):
        import harness
        out = io.StringIO()
        try:
            with contextlib.redirect_stdout(out):
                harness.begin(self.name)
                try:
                    runpy.run_path(str(self.path), run_name="__test__")
                finally:
                    harness.end()
        finally:
            self.output = out.getvalue()
            # show the checks under "Captured stdout" too
            sys.stdout.write(self.output)
        passed = len(re.findall(r"^PASS", self.output, re.M))
        failed = re.findall(r"^FAIL (.*)", self.output, re.M)
        errs = re.search(r"PAGE ERRORS: (.*)", self.output)
        problems = ["check failed: " + f for f in failed]
        if errs and errs.group(1) not in ("[]", ""):
            problems.append("JavaScript errors on the page: " + errs.group(1))
        if passed == 0:
            problems.append("no checks ran")
        if problems:
            raise ChecksFailed("%d passed, %d failed\n  " % (passed, len(failed)) + "\n  ".join(problems))
        self.user_properties.append(("checks", passed))

    def repr_failure(self, excinfo):
        if isinstance(excinfo.value, ChecksFailed):
            return str(excinfo.value)
        return super().repr_failure(excinfo)

    def reportinfo(self):
        return self.path, None, self.name


def pytest_sessionfinish(session):
    if "harness" in sys.modules:
        sys.modules["harness"].shutdown()
