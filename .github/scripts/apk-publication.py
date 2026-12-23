"""Verify the website APK, prepare an atomic publication, or check live delivery.

Uses Android SDK tools to verify actual signatures and manifest data. Never signs APKs.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import urllib.request

PACKAGE = "bg.koshiyam.app"
# Certificate of the APK already offered to users; a new key cannot update those installs.
CERTIFICATE = "a225c1c84a872886c0bff5a9d95343768651ffd330fa4b22e589841b88f45119"
ROOT = Path(__file__).resolve().parents[2]
APK_PATH = Path("web/public/download/koshiyam.apk")
MANIFEST_PATH = Path("web/public/download/koshiyam.json")
DOWNLOAD_PATH = Path("web/lib/download.ts")
PUBLICATION_PATHS = {str(p) for p in (APK_PATH, MANIFEST_PATH, DOWNLOAD_PATH)}


def publication_only(paths):
    """True for a commit that only publishes: the generated download files, with at most the release acceptance
    record and Markdown docs beside them (the documented release PR). Such a commit must not sign another APK."""
    paths = set(paths)
    published = paths & PUBLICATION_PATHS
    others = paths - PUBLICATION_PATHS
    return bool(published) and all(p.startswith("docs/") and p.endswith((".md", "acceptance.json")) for p in others)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def tool(name, *args):
    directory = os.environ.get("ANDROID_BUILD_TOOLS")
    if directory:
        suffix = ".bat" if os.name == "nt" and name == "apksigner" else ".exe" if os.name == "nt" else ""
        name = str(Path(directory) / (name + suffix))
    return subprocess.check_output([name, *map(str, args)], text=True, stderr=subprocess.STDOUT)


def inspect_apk(path):
    # A successful verifier exit is mandatory; merely extracting a certificate is insufficient.
    signature = tool("apksigner", "verify", "--verbose", "--print-certs", path)
    certificates = re.findall(r"Signer #\d+ certificate SHA-256 digest: ([0-9a-fA-F]{64})", signature)
    require([x.lower() for x in certificates] == [CERTIFICATE], "APK signing certificate differs from the installed website APK")
    require(re.search(r"Verified using v[23] scheme.*: true", signature), "APK needs a verified v2 or v3 signature")
    badging = tool("aapt2", "dump", "badging", path)
    package = re.search(r"package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'", badging)
    require(package is not None and package[1] == PACKAGE, "Unexpected APK package")
    require("application-debuggable" not in badging, "Debug APKs cannot be published")
    xml = tool("aapt2", "dump", "xmltree", path, "--file", "AndroidManifest.xml")
    require(not re.search(r"android:(?:debuggable|testOnly)\b[^\n]*=\(type 0x12\)0x(?:ffffffff|1)\b", xml), "Debug or test-only APK")
    minimum = re.search(r"minSdkVersion:'(\d+)'", badging)
    target = re.search(r"targetSdkVersion:'(\d+)'", badging)
    require(minimum is not None and target is not None, "Missing SDK compatibility metadata")
    data = Path(path).read_bytes()
    return dict(package=package[1], versionCode=int(package[2]), versionName=package[3],
                minSdk=int(minimum[1]), targetSdk=int(target[1]), certificateSha256=CERTIFICATE,
                sha256=hashlib.sha256(data).hexdigest(), sizeBytes=len(data))


def compatible(candidate, baseline):
    require(candidate["package"] == baseline["package"] == PACKAGE, "Package changed")
    require(candidate["certificateSha256"] == baseline["certificateSha256"] == CERTIFICATE, "Signing key changed")
    require(candidate["versionCode"] > baseline["versionCode"], "Replacement versionCode must increase")
    require(candidate["minSdk"] <= baseline["minSdk"], "Replacement drops supported Android versions")
    require(candidate["targetSdk"] >= baseline["targetSdk"], "Replacement lowers target SDK")


def check_static(root=ROOT):
    actual = inspect_apk(root / APK_PATH)
    metadata = json.loads((root / MANIFEST_PATH).read_text(encoding="utf-8"))
    require(all(metadata.get(k) == v for k, v in actual.items()), "Static APK and provenance disagree")
    require(re.fullmatch(r"[0-9a-f]{40}", metadata.get("sourceCommit", "")) is not None, "Missing source commit")
    download = (root / DOWNLOAD_PATH).read_text(encoding="utf-8")
    require(f'APK_VERSION = {json.dumps(actual["versionName"])};' in download, "Website version differs from APK manifest")
    require(f'APK_SHA256 = "{actual["sha256"]}";' in download, "Website hash differs from APK bytes")
    return metadata


def prepare(candidate, source, run_url, root=ROOT):
    require(re.fullmatch(r"[0-9a-f]{40}", source) is not None, "Expected exact source commit")
    require(re.fullmatch(r"https://(?:github\.com/beezelbutt94/App/actions/runs/\d+|circleci\.com/gh/beezelbutt94/App/\d+)", run_url) is not None, "Expected verified GitHub Actions or CircleCI run URL")
    current = check_static(root)
    replacement = inspect_apk(candidate)
    compatible(replacement, current)
    metadata = dict(replacement, sourceCommit=source, sourceRun=run_url)
    # All gates run before touching any publication file; git commits all three together.
    shutil.copyfile(candidate, root / APK_PATH)
    (root / MANIFEST_PATH).write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
    (root / DOWNLOAD_PATH).write_text(
        "// Generated from the verified signed APK; see docs/APK_PUBLICATION.md.\n"
        f'export const APK_VERSION = {json.dumps(replacement["versionName"])};\n'
        f'export const APK_SIZE_MB = {round(replacement["sizeBytes"] / 1_000_000, 1)};\n'
        f'export const APK_SHA256 = "{replacement["sha256"]}";\n'
        'export const APK_URL = `/download/koshiyam.apk?v=${APK_SHA256}`;\n'
        'export const PLAY_URL = process.env.NEXT_PUBLIC_PLAY_STORE_URL?.trim() || "";\n', encoding="utf-8")
    return check_static(root)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def verify_live(base_url, expected):
    require(base_url.startswith("https://"), "Live URL must use HTTPS")
    opener = urllib.request.build_opener(NoRedirect)
    request = urllib.request.Request(base_url.rstrip("/") + "/download/koshiyam.apk?v=" + expected["sha256"],
                                     headers={"Cache-Control": "no-cache"})
    with opener.open(request, timeout=60) as response:
        require(response.status == 200, "Download must return HTTP 200 without a redirect")
        require(response.headers.get_content_type() == "application/vnd.android.package-archive", "Download returned a non-APK content type")
        require("attachment" in response.headers.get("Content-Disposition", "").lower(), "Download lacks attachment disposition")
        digest = hashlib.sha256()
        length = 0
        while chunk := response.read(1024 * 1024):
            digest.update(chunk)
            length += len(chunk)
        require(length == expected["sizeBytes"] and digest.hexdigest() == expected["sha256"], "Live download differs from verified static APK")
    return {"url": request.full_url, "sha256": digest.hexdigest(), "sizeBytes": length}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["check", "prepare", "live", "needed"])
    parser.add_argument("--candidate", type=Path)
    parser.add_argument("--source")
    parser.add_argument("--run-url")
    parser.add_argument("--base-url")
    args = parser.parse_args()
    if args.command == "needed":
        # Publishing the generated APK must not start another publication cycle.
        paths = subprocess.check_output(["git", "diff", "--name-only", "HEAD^", "HEAD"], cwd=ROOT, text=True).splitlines()
        print("false" if publication_only(paths) else "true")
        return
    if args.command == "prepare":
        require(args.candidate is not None, "Missing --candidate")
        result = prepare(args.candidate, args.source or "", args.run_url or "")
    elif args.command == "live":
        require(bool(args.base_url), "Missing --base-url")
        result = verify_live(args.base_url, check_static())
    else:
        result = check_static()
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
