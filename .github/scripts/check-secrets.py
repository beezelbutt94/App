#!/usr/bin/env python3
"""Fails when a secret is committed: server keys must live in Vercel / Supabase / GitHub secrets, never in the repo.

The only key allowed in source is Supabase's public anon key (role "anon", protected by row-level security): it
ships inside every app and web page by design. Any other Supabase JWT (service_role) fails the check.
"""
import base64
import json
import re
import subprocess
import sys

PATTERNS = {
    "Stripe secret or restricted key": re.compile(r"\b[sr]k_(?:live|test)_[A-Za-z0-9]{16,}"),
    "Stripe webhook signing secret": re.compile(r"\bwhsec_[A-Za-z0-9]{16,}"),
    "Anthropic API key": re.compile(r"\bsk-ant-[A-Za-z0-9_-]{16,}"),
    "Supabase secret key": re.compile(r"\bsb_secret_[A-Za-z0-9_-]{16,}"),
    "Google API key": re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b"),
    "GitHub token": re.compile(r"\bgh[pousr]_[A-Za-z0-9]{30,}"),
    "private key": re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
}
JWT = re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}")
SKIP = re.compile(r"(^|/)(test|tests)/|\.(apk|png|jpg|jpeg|webp|ico|jar|keystore|jks)$|package-lock\.json$")


def jwt_role(payload: str) -> str | None:
    try:
        return json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4))).get("role")
    except Exception:
        return None


def main() -> int:
    files = subprocess.run(["git", "ls-files"], capture_output=True, text=True, check=True).stdout.split()
    problems = []
    for path in files:
        if SKIP.search(path):
            continue
        try:
            text = open(path, encoding="utf-8").read()
        except (UnicodeDecodeError, OSError):
            continue
        for number, line in enumerate(text.splitlines(), 1):
            for name, pattern in PATTERNS.items():
                if pattern.search(line):
                    problems.append(f"{path}:{number}: {name}")
            for match in JWT.finditer(line):
                if jwt_role(match.group(1)) != "anon":
                    problems.append(f"{path}:{number}: Supabase JWT that is not the public anon key")
    for problem in problems:
        print(f"::error::{problem} — move it to an environment variable or secret store")
    print(f"checked {len(files)} files, {len(problems)} secret(s) found")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
