"""Certificate checks that also work where Python has no certificates of its own.

Python from python.org on macOS starts with an empty list, so every site would
look untrusted. The certifi list fills the gap. Checking is never turned off.
"""

from __future__ import annotations

import ssl

import certifi


def trusted_context() -> ssl.SSLContext:
    context = ssl.create_default_context()
    if not context.cert_store_stats()["x509_ca"]:
        context.load_verify_locations(certifi.where())
    return context
