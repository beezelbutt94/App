"""Regression tests for the check that no workflow job is skipped behind a job that carries on."""
import importlib.util
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("check_workflow_needs", Path(__file__).with_name("check_workflow_needs.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

CI = module.WORKFLOWS / "ci.yml"

# The shape main had from 14 November 2026 (commit fc29ce2): scope is skipped on a push, build carries on, and the
# job after build has no status function, so it is skipped on every push with every check green.
SKIPPED_ON_PUSH = """
name: CI
on: [push, pull_request]
jobs:
  scope:
    runs-on: ubuntu-latest
    if: github.event_name == 'pull_request'
    steps:
      - run: echo scope
  build:
    needs: [scope]
    if: ${{ !cancelled() && github.event_name == 'push' }}
    runs-on: ubuntu-latest
    steps:
      - if: always()
        run: echo build
  publish:
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    needs: [build]
    runs-on: ubuntu-latest
    steps:
      - run: echo publish
"""


class ParserTests(unittest.TestCase):
    def test_reads_every_form_of_needs_and_if(self):
        jobs = module.parse_jobs("""
on: push
jobs:
  first:
    runs-on: ubuntu-latest
  second:
    needs: first  # one job
    if: "github.ref == 'refs/heads/main'"   # quoted, with a comment
  third:
    needs:
      - first
      - "second"
    if: >-
      ${{ !cancelled()
      && needs.first.result == 'success' }}
  fourth:
    needs: [ first, 'second',
             third ]
    if: github.event_name == 'push' &&
        github.ref == 'refs/heads/main'
    steps:
      - if: always()
        run: echo not a job condition
env:
  IF: ignored
""")
        self.assertEqual(jobs["first"], {"needs": [], "if": ""})
        self.assertEqual(jobs["second"], {"needs": ["first"], "if": "github.ref == 'refs/heads/main'"})
        self.assertEqual(jobs["third"], {"needs": ["first", "second"],
                                         "if": "${{ !cancelled() && needs.first.result == 'success' }}"})
        self.assertEqual(jobs["fourth"], {"needs": ["first", "second", "third"],
                                          "if": "github.event_name == 'push' && github.ref == 'refs/heads/main'"})
        self.assertEqual(list(jobs), ["first", "second", "third", "fourth"])

    def test_a_hash_inside_quotes_is_not_a_comment(self):
        jobs = module.parse_jobs("jobs:\n  one:\n    if: contains(github.event.head_commit.message, '#release')\n")
        self.assertEqual(jobs["one"]["if"], "contains(github.event.head_commit.message, '#release')")

    def test_refuses_what_it_cannot_read(self):
        for text in ("name: x\n",                                             # no jobs
                     "jobs:\n",                                               # empty jobs
                     "jobs:\n  one:\n    needs: [a, [b]]\n",                  # nested list
                     "jobs:\n  one:\n    needs:\n      first: second\n",      # a mapping
                     "jobs:\n  one: {needs: [a]}\n",                          # a job written inline
                     "jobs:\n  one:\n    runs-on: x\n  one:\n    runs-on: y\n"):  # the same job twice
            with self.assertRaises(module.WorkflowSyntax, msg=text):
                module.parse_jobs(text)

    def test_an_unknown_needed_job_is_an_error(self):
        with self.assertRaises(module.WorkflowSyntax):
            module.silent_skips(module.parse_jobs("jobs:\n  one:\n    needs: [missing]\n"))

    def test_agrees_with_a_yaml_library_where_one_is_installed(self):
        try:
            import yaml
        except ImportError:  # the CI runner has none; the cases above and the real files below still run
            return
        for path in sorted(module.WORKFLOWS.iterdir()):
            if path.suffix not in (".yml", ".yaml"):
                continue
            text = path.read_text(encoding="utf-8")
            expected = {}
            for job, body in yaml.safe_load(text)["jobs"].items():
                needs = body.get("needs", [])
                expected[job] = {"needs": [needs] if isinstance(needs, str) else list(needs),
                                 "if": " ".join(str(body.get("if", "")).split())}
            actual = {job: {"needs": body["needs"], "if": " ".join(body["if"].split())}
                      for job, body in module.parse_jobs(text, path.name).items()}
            self.assertEqual(actual, expected, path.name)


class SilentSkipTests(unittest.TestCase):
    def test_finds_the_job_that_was_off_on_main(self):
        self.assertEqual(module.silent_skips(module.parse_jobs(SKIPPED_ON_PUSH)), [("publish", "build", "scope")])

    def test_the_wildcard_is_refused_in_the_publication_condition(self):
        jobs = module.parse_jobs(CI.read_text(encoding="utf-8"), CI.name)
        with_wildcard = {**jobs["publish-apk"], "if": jobs["publish-apk"]["if"].replace(
            "}}", "&& !contains(needs.*.result, 'failure') }}")}
        self.assertEqual(module.publication_errors({**jobs, "publish-apk": with_wildcard}),
                         ["publish-apk: name each needed job; needs.* also holds the jobs further up the chain"])

    def test_a_status_function_on_the_last_job_clears_it(self):
        fixed = SKIPPED_ON_PUSH.replace(
            "    if: github.event_name == 'push' && github.ref == 'refs/heads/main'\n    needs: [build]",
            "    if: ${{ !cancelled() && needs.build.result == 'success' }}\n    needs: [build]")
        self.assertNotEqual(fixed, SKIPPED_ON_PUSH)
        self.assertEqual(module.silent_skips(module.parse_jobs(fixed)), [])

    def test_success_is_not_enough(self):
        # success() is the default a job gets anyway: it is false as soon as a job up the chain was skipped.
        still = SKIPPED_ON_PUSH.replace(
            "    if: github.event_name == 'push' && github.ref == 'refs/heads/main'\n    needs: [build]",
            "    if: success() && github.ref == 'refs/heads/main'\n    needs: [build]")
        self.assertNotEqual(still, SKIPPED_ON_PUSH)
        self.assertEqual(module.silent_skips(module.parse_jobs(still)), [("publish", "build", "scope")])

    def test_a_skip_several_jobs_up_is_found(self):
        longer = SKIPPED_ON_PUSH.replace("    needs: [build]", "    needs: [pack]") + """
  pack:
    needs: build
    runs-on: ubuntu-latest
"""
        found = module.silent_skips(module.parse_jobs(longer))
        self.assertIn(("publish", "build", "scope"), found)
        self.assertIn(("pack", "build", "scope"), found)

    def test_an_ordinary_skip_is_left_alone(self):
        # The job after a conditional job is meant to be skipped with it: nothing carries on in between.
        jobs = module.parse_jobs("""
jobs:
  agent:
    if: vars.ENABLED == 'true'
    runs-on: ubuntu-latest
  open-prs:
    needs: [agent]
    if: needs.agent.outputs.branches != ''
    runs-on: ubuntu-latest
  report:
    needs: [open-prs]
    runs-on: ubuntu-latest
""")
        self.assertEqual(module.silent_skips(jobs), [])

    def test_a_job_that_carries_on_without_a_conditional_job_above_it_is_fine(self):
        jobs = module.parse_jobs("""
jobs:
  build:
    runs-on: ubuntu-latest
  notify:
    needs: [build]
    if: always()
    runs-on: ubuntu-latest
  after:
    needs: [notify]
    runs-on: ubuntu-latest
""")
        self.assertEqual(module.silent_skips(jobs), [])


class RepositoryWorkflowTests(unittest.TestCase):
    def test_no_workflow_has_a_silently_skipped_job(self):
        self.assertEqual(module.check(), [])

    def test_the_publication_job_is_as_intended(self):
        jobs = module.parse_jobs(CI.read_text(encoding="utf-8"), CI.name)
        self.assertEqual(module.publication_errors(jobs), [])
        self.assertEqual(module.silent_skips(jobs, CI.name), [])

    def test_the_condition_main_had_is_refused(self):
        text = CI.read_text(encoding="utf-8")
        start = text.index("  publish-apk:")
        begin = text.index("    if: >-", start)
        end = text.index("    needs: [secrets,", begin)
        old = text[:begin] + "    if: github.event_name == 'push' && github.ref == 'refs/heads/main'\n" + text[end:]
        with tempfile.TemporaryDirectory() as folder:
            Path(folder, "ci.yml").write_text(old, encoding="utf-8")
            problems = module.check(Path(folder))
        self.assertTrue(any("publish-apk is skipped whenever android-scope is skipped" in p for p in problems), problems)
        self.assertTrue(any("condition lacks !cancelled()" in p for p in problems), problems)

    def test_the_signing_job_cannot_be_opened_to_other_events(self):
        jobs = module.parse_jobs(CI.read_text(encoding="utf-8"), CI.name)
        good = dict(jobs["publish-apk"])
        changes = [
            lambda c: c.replace("github.event_name == 'push'", "github.event_name != 'schedule'"),
            lambda c: c.replace("github.ref == 'refs/heads/main'", "startsWith(github.ref, 'refs/heads/')"),
            lambda c: c.replace("!cancelled()", "always()"),
            lambda c: c.replace("}}", "|| github.event_name == 'workflow_dispatch' }}"),
            # The form first tried here: it reads well and is skipped on every push (see the checker's docstring).
            lambda c: c.replace("needs.android.result == 'success'", "!contains(needs.*.result, 'skipped')"),
            lambda c: c.replace("needs.apk-download.result == 'success'", "needs.apk-download.result != 'failure'"),
        ]
        # Each of the nine jobs has to be named: leaving any one out is refused.
        changes += [lambda c, job=job: c.replace(f"&& needs.{job}.result == 'success'", "")
                    for job in module.PUBLICATION_NEEDS if job != "secrets"]
        changes.append(lambda c: c.replace("needs.secrets.result == 'success' &&", ""))
        self.assertEqual(len(changes), 6 + len(module.PUBLICATION_NEEDS))
        for change in changes:
            changed = change(good["if"])
            self.assertNotEqual(changed, good["if"])
            self.assertTrue(module.publication_errors({**jobs, "publish-apk": {**good, "if": changed}}), changed)
        fewer = {**good, "needs": [n for n in good["needs"] if n != "apk-download"]}
        self.assertTrue(module.publication_errors({**jobs, "publish-apk": fewer}))
        self.assertEqual(module.publication_errors({name: body for name, body in jobs.items() if name != "publish-apk"}),
                         ["publish-apk: job not found"])

    def test_a_missing_or_empty_workflow_folder_fails(self):
        with tempfile.TemporaryDirectory() as folder:
            self.assertTrue(module.check(Path(folder)))
            Path(folder, "other.yml").write_text("jobs:\n  one:\n    runs-on: x\n", encoding="utf-8")
            self.assertEqual(module.check(Path(folder)), [f"{folder}: ci.yml not found"])


if __name__ == "__main__":
    unittest.main()
