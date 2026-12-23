#!/usr/bin/env python3
"""Verify a compiled Classic release, extract it safely, and check its live bytes."""

import argparse
import hashlib
import io
from html.parser import HTMLParser
import json
from pathlib import Path, PurePosixPath
import re
import stat
import sys
import time
from urllib.error import URLError
from urllib.parse import quote, unquote, urljoin, urlsplit
from urllib.request import Request, urlopen
import zipfile


SOURCE_REVISION = "source-archive-sha256:2084f71d6c8e961bb53476df4320b000894dd4c5d929e78c228f6e97cc3d17bc + patch-sha256:d110bc10427e55d84ec16a9e27d6d4d007955a15fb6ab1ab372d782f382dc825 + safety-sha256:035ee94ea43545d53c8efc44dae5a939576b95b1c424ab26319e3407e416f3dd"
RECEIPT = "build-receipt.json"
SHA256 = re.compile(r"[0-9a-f]{64}\Z")
REQUIRED = {
    "index.html",
    "recovery.html",
    *(
        "native-kernel/" + name
        for name in (
            "LICENSE.LGPL-2.1", "LICENSE.OCCT-Exception", "LICENSE.mimalloc",
            "NOTICE.txt",
        )
    ),
    *(
        "native-kernel/analytic/" + name
        for name in (
            "LICENSE", "LICENSE.FreeType", "LICENSE.FreeType-BDF",
            "LICENSE.FreeType-HarfBuzz-source.txt", "LICENSE.FreeType-PCF",
            "LICENSE.FreeType-choice", "LICENSE.FreeType-zlib-source.txt",
            "LICENSE.OCCT-Exception", "LICENSE.RapidJSON", "LICENSE.mimalloc",
            "NOTICE.txt",
        )
    ),
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def safe_path(value):
    require(isinstance(value, str) and value, "Missing file path")
    require(
        "\\" not in value and "\0" not in value
        and not value.startswith("/")
        and all(part not in ("", ".", "..") for part in value.split("/")),
        f"Unsafe file path: {value!r}",
    )
    return value


def digest(stream, output=None):
    result, size = hashlib.sha256(), 0
    while chunk := stream.read(1024 * 1024):
        size += len(chunk)
        result.update(chunk)
        if output is not None:
            output.write(chunk)
    return size, result.hexdigest()


def json_object(raw, label):
    value = json.loads(raw)
    require(isinstance(value, dict), f"{label} must be a JSON object")
    return value


def inspect_release(release_path):
    release = json_object(release_path.read_bytes(), "release.json")
    require(release.get("sourceRevision") == SOURCE_REVISION, "Unexpected source revision")
    require(release.get("archive") == "classic-dist.zip", "Expected classic-dist.zip")
    require(isinstance(release.get("sha256"), str)
            and SHA256.fullmatch(release["sha256"]), "Invalid archive SHA-256")
    archive_path = release_path.parent / release["archive"]
    if "archiveParts" in release:
        parts = release["archiveParts"]
        require(parts == ["classic-dist.zip.001", "classic-dist.zip.002"],
                "Unexpected release volume names")
        # Use the same verified ZIP for inspection and extraction. No
        # unverified combined file or previous build is read from disk.
        archive_path = io.BytesIO()
        for name in parts:
            part = release_path.parent / name
            require(not part.is_symlink() and part.is_file() and
                    0 < part.stat().st_size <= 8 * 1024 * 1024,
                    f"Invalid release volume: {name}")
            with part.open("rb") as stream:
                digest(stream, archive_path)
        require(archive_path.tell() == release["archiveBytes"], "Invalid archive size")
        archive_path.seek(0)
        _, actual = digest(archive_path)
        archive_path.seek(0)
    else:
        with archive_path.open("rb") as stream:
            _, actual = digest(stream)
    require(actual == release["sha256"], "Archive SHA-256 does not match release.json")

    with zipfile.ZipFile(archive_path) as archive:
        members, names = {}, set()
        for info in archive.infolist():
            name = safe_path(info.filename.rstrip("/") if info.is_dir() else info.filename)
            require(name not in names, f"Duplicate archive member: {name}")
            names.add(name)
            mode = info.external_attr >> 16
            require(not stat.S_ISLNK(mode), f"Archive symlink is forbidden: {name}")
            require(stat.S_IFMT(mode) in (0, stat.S_IFREG, stat.S_IFDIR),
                    f"Unsupported archive member: {name}")
            require(not info.flag_bits & 1, f"Encrypted archive member: {name}")
            if not info.is_dir():
                require(not stat.S_ISDIR(mode), f"Inconsistent archive directory: {name}")
                members[name] = info
        require(RECEIPT in members, "Archive is missing build-receipt.json")
        require(members[RECEIPT].file_size < 4 * 1024 * 1024, "Build receipt is too large")
        receipt_bytes = archive.read(RECEIPT)
        receipt = json_object(receipt_bytes, RECEIPT)
        require(receipt.get("sourceRevision") == SOURCE_REVISION,
                "Build receipt source revision does not match")
        require(receipt.get("base") == "./", "Build receipt must use relative base './'")
        require(isinstance(receipt.get("files"), list), "Build receipt requires a files array")
        records = {}
        for entry in receipt["files"]:
            require(isinstance(entry, dict), "Invalid build receipt file entry")
            name = safe_path(entry.get("path"))
            require(name != RECEIPT, "The receipt must not list itself")
            require(name not in records, f"Duplicate build receipt file: {name}")
            require(type(entry.get("size")) is int and entry["size"] >= 0,
                    f"Invalid file size: {name}")
            require(isinstance(entry.get("sha256"), str)
                    and SHA256.fullmatch(entry["sha256"]), f"Invalid SHA-256: {name}")
            records[name] = entry
        require(set(members) == set(records) | {RECEIPT},
                "Archive files do not exactly match the build receipt")
        require(REQUIRED <= records.keys(),
                "Missing entry points or native licenses: " + ", ".join(sorted(REQUIRED - records.keys())))
        for name, entry in records.items():
            require(members[name].file_size == entry["size"], f"Archive file size mismatch: {name}")
        wasm = [name for name in records if name.endswith(".wasm")]
        for prefix in ("lightbox_native_single-", "owned_analytic_single-"):
            require(any(PurePosixPath(name).name.startswith(prefix) for name in wasm),
                    f"Missing native kernel: {prefix}*.wasm")
        html = {name: archive.read(name).decode("utf-8") for name in ("index.html", "recovery.html")}
    return archive_path, records, receipt_bytes, html


def extract_release(archive_path, destination, records, receipt_bytes):
    require(not destination.exists(), f"Extraction target already exists: {destination}")
    destination.mkdir(parents=True)
    with zipfile.ZipFile(archive_path) as archive:
        for name, entry in records.items():
            target = destination.joinpath(*name.split("/"))
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(name) as source, target.open("xb") as output:
                actual = digest(source, output)
            require(actual == (entry["size"], entry["sha256"]), f"File checksum mismatch: {name}")
    (destination / RECEIPT).write_bytes(receipt_bytes)
    actual_files = {path.relative_to(destination).as_posix() for path in destination.rglob("*") if path.is_file()}
    require(actual_files == set(records) | {RECEIPT}, "Extracted file list does not match receipt")
    print(f"Verified and extracted {len(records)} files from source {SOURCE_REVISION}.")


class AssetLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.scripts, self.styles = [], []

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if tag == "script" and attrs.get("src"):
            self.scripts.append(attrs["src"])
        if tag == "link" and "stylesheet" in (attrs.get("rel") or "").split() and attrs.get("href"):
            self.styles.append(attrs["href"])


def remote_selection(records, html):
    selected = {"index.html", "recovery.html"}
    for name, content in html.items():
        links = AssetLinks()
        links.feed(content)
        require(links.scripts, f"No emitted JavaScript entry in {name}")
        for reference in links.scripts[:1] + links.styles[:1]:
            parsed = urlsplit(reference)
            require(not parsed.scheme and not parsed.netloc and not parsed.path.startswith("/"),
                    f"Entry asset must be relative: {reference}")
            path = unquote(parsed.path)
            if path.startswith("./"):
                path = path[2:]
            path = safe_path(path)
            require(path in records, f"Entry asset is missing from receipt: {path}")
            selected.add(path)
    styles = sorted(name for name in records if name.endswith(".css"))
    require(styles, "No emitted CSS asset in receipt")
    selected.add(styles[0])
    selected.update(name for name in records if name.endswith(".wasm"))
    if ".vite/manifest.json" in records:
        selected.add(".vite/manifest.json")
    return sorted(selected)


def verify_remote_file(base_url, name, size, expected, version, attempts=5):
    url = urljoin(base_url, quote(name, safe="/")) + "?release=" + version
    for attempt in range(attempts):
        try:
            request = Request(url, headers={"Cache-Control": "no-cache", "User-Agent": "Valofab-Classic-Release-Check"})
            with urlopen(request, timeout=60) as response:
                actual = digest(response)
            require(actual == (size, expected), f"Public size/SHA-256 mismatch: {name}")
            print(f"Verified public file: {name} ({size} bytes)")
            return
        except (URLError, OSError, ValueError) as error:
            if attempt + 1 == attempts:
                raise ValueError(f"Public verification failed for {name}: {error}") from error
            time.sleep(2 ** attempt)


def verify_public(base_url, records, receipt_bytes, html):
    parsed = urlsplit(base_url)
    require(parsed.scheme in ("http", "https") and parsed.netloc and not parsed.query and not parsed.fragment,
            "Expected a complete Pages URL without query or fragment")
    base_url = base_url.rstrip("/") + "/"
    version = hashlib.sha256(receipt_bytes).hexdigest()
    verify_remote_file(base_url, RECEIPT, len(receipt_bytes), version, version)
    selected = remote_selection(records, html)
    for name in selected:
        entry = records[name]
        verify_remote_file(base_url, name, entry["size"], entry["sha256"], version)
    print(f"Public release verified: {base_url} ({len(selected)} assets plus receipt).")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--extract", action="store_true", help="Verify archive and extract to dist")
    action.add_argument("--url", help="Verify the deployed release at this Pages URL")
    parser.add_argument("--release", type=Path, default=Path("release.json"))
    parser.add_argument("--dist", type=Path, default=Path("dist"))
    args = parser.parse_args()
    archive, records, receipt_bytes, html = inspect_release(args.release)
    if args.extract:
        remote_selection(records, html)
        extract_release(archive, args.dist, records, receipt_bytes)
    else:
        verify_public(args.url, records, receipt_bytes, html)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, zipfile.BadZipFile, RuntimeError) as error:
        print(f"Release verification failed: {error}", file=sys.stderr)
        sys.exit(1)

