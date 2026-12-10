import importlib.util
import json
import tempfile
from pathlib import Path
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("publication", Path(__file__).with_name("apk-publication.py"))
publication = importlib.util.module_from_spec(spec)
spec.loader.exec_module(publication)


class PublicationSafety(unittest.TestCase):
    def metadata(self, **overrides):
        return dict(package=publication.PACKAGE, certificateSha256=publication.CERTIFICATE,
                    versionCode=13, minSdk=26, targetSdk=35, **overrides)

    def test_release_merge_does_not_start_another_publication(self):
        generated = sorted(publication.PUBLICATION_PATHS)
        # The documented release PR: the generated files plus the acceptance record (and release notes).
        self.assertTrue(publication.publication_only(generated + ["docs/release/acceptance.json"]))
        self.assertTrue(publication.publication_only(generated + ["docs/release/acceptance.json", "docs/APK_PUBLICATION.md"]))
        self.assertTrue(publication.publication_only(generated))
        # Anything that changes the app, and a docs-only change, still publishes a new candidate.
        self.assertFalse(publication.publication_only(generated + ["android/app/build.gradle.kts"]))
        self.assertFalse(publication.publication_only(generated + ["docs/release/acceptance.py"]))
        # Only under docs/: a Markdown or JSON file elsewhere can be part of what the APK or the site ships.
        self.assertFalse(publication.publication_only(generated + ["android/app/src/main/assets/licences.md"]))
        self.assertFalse(publication.publication_only(generated + ["web/public/acceptance.json"]))
        self.assertFalse(publication.publication_only(generated + ["notdocs/release/acceptance.json"]))
        self.assertFalse(publication.publication_only(["docs/release/acceptance.json"]))
        self.assertFalse(publication.publication_only([]))

    def test_requires_increasing_version_code(self):
        for code in [12, 13]:
            candidate = self.metadata()
            candidate['versionCode'] = code
            with self.assertRaisesRegex(ValueError, 'increase'):
                publication.compatible(candidate, self.metadata())
        candidate['versionCode'] = 14
        publication.compatible(candidate, self.metadata())

    def test_rejects_incompatible_replacements(self):
        for field, value in [('package', 'bg.other.app'), ('certificateSha256', '0' * 64), ('minSdk', 27), ('targetSdk', 34)]:
            candidate = self.metadata()
            candidate.update(versionCode=14)
            candidate[field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                publication.compatible(candidate, self.metadata())

    def test_signature_verifier_failure_cannot_publish(self):
        with patch.object(publication, 'tool', side_effect=RuntimeError('invalid signature')):
            with self.assertRaisesRegex(RuntimeError, 'invalid signature'):
                publication.inspect_apk(Path('unsigned.apk'))

    def test_debug_certificate_is_rejected(self):
        with patch.object(publication, 'tool', return_value='Signer #1 certificate SHA-256 digest: ' + '0' * 64):
            with self.assertRaisesRegex(ValueError, 'certificate'):
                publication.inspect_apk(Path('debug.apk'))

    def test_failed_preparation_preserves_all_static_files(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for path in publication.PUBLICATION_PATHS:
                file = root / path
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(b'existing published bytes')
            candidate = self.metadata()
            with patch.object(publication, 'check_static', return_value=self.metadata()), patch.object(publication, 'inspect_apk', return_value=candidate):
                with self.assertRaisesRegex(ValueError, 'increase'):
                    publication.prepare(Path('candidate.apk'), 'a' * 40, 'https://github.com/beezelbutt94/App/actions/runs/123', root)
            for path in publication.PUBLICATION_PATHS:
                self.assertEqual((root / path).read_bytes(), b'existing published bytes')

    def test_circleci_run_url_is_scoped_to_this_repository(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            candidate_file = root / "candidate.apk"
            candidate_file.write_bytes(b"verified candidate placeholder")
            for pub_path in publication.PUBLICATION_PATHS:
                (root / pub_path).parent.mkdir(parents=True, exist_ok=True)
            replacement = self.metadata()
            replacement.update(versionCode=14, versionName="1.3.9+circleci.578.test", sizeBytes=30, sha256="b" * 64)
            with patch.object(publication, "check_static", return_value=self.metadata()), \
                 patch.object(publication, "inspect_apk", return_value=replacement):
                publication.prepare(candidate_file, "a" * 40,
                                    "https://circleci.com/gh/beezelbutt94/App/578", root)
            metadata = json.loads((root / publication.MANIFEST_PATH).read_text())
            self.assertEqual(metadata["sourceRun"], "https://circleci.com/gh/beezelbutt94/App/578")
            for url in ("https://circleci.com/gh/attacker/App/578",
                        "https://circleci.com/gh/beezelbutt94/App/578/extra",
                        "https://example.com/gh/beezelbutt94/App/578"):
                with self.subTest(url=url), self.assertRaisesRegex(ValueError, "verified GitHub Actions or CircleCI"):
                    publication.prepare(candidate_file, "a" * 40, url, root)

    def test_download_redirect_is_not_followed(self):
        self.assertIsNone(publication.NoRedirect().redirect_request(None, None, 307, '', {}, 'https://example.test/login'))


if __name__ == '__main__':
    unittest.main()
