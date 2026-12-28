#!/usr/bin/env python3
"""Capture public static resources and compare immutable website snapshots.

Python 3.10+, standard library only. Never executes downloaded JavaScript,
reads browser credentials, logs in, calls application APIs, or edits the site.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import contextlib
import datetime as dt
import difflib
import gzip
import hashlib
from html.parser import HTMLParser
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import sys
import time
import urllib.error
import urllib.parse as url
import urllib.request
import uuid
import zipfile
import zlib

REPO = Path(__file__).resolve().parents[1]
STATIC = re.compile(r"\.(?:js|mjs|css|json|webmanifest|wasm|png|jpe?g|gif|webp|svg|ico|avif|ogg|mp3|m4a|wav|mp4|webm|woff2?|ttf|otf|bin|dat|txt|glsl)$", re.I)
TEXT = {".html", ".js", ".mjs", ".css", ".json", ".webmanifest", ".svg", ".txt", ".glsl"}
STRINGS = re.compile(r"\"(?:\\.|[^\"\\])*\"|'(?:\\.|[^'\\])*'|" + chr(96) + "[^" + chr(96) + "]*" + chr(96), re.S)
CSS_URL = re.compile(r"url\(\s*['\"]?([^'\"\s)]+)|@import\s+['\"]([^'\"]+)", re.I)
PACK_START = re.compile(r"\)\s*\(\s*(\[\s*\[\s*\")")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def origin(address):
    p = url.urlsplit(address)
    return f"{p.scheme}://{p.netloc}"


def normalize(address):
    p = url.urlsplit(address)
    if p.scheme not in ("http", "https") or not p.hostname or p.username or p.password:
        raise ValueError("not an HTTP resource URL")
    return url.urlunsplit((p.scheme.lower(), p.netloc.lower(), p.path or "/", p.query, ""))


def validate_path(key):
    if not key or key.startswith("/") or "\\" in key or ":" in key or ".." in PurePosixPath(key).parts:
        raise ValueError(f"unsafe snapshot path: {key}")


def safe_path(key):
    validate_path(key)
    encoded = []
    reserved = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}
    for part in PurePosixPath(key).parts:
        if part.upper().split(".")[0] in reserved:
            part = "_" + part
        encoded.append(url.quote(part, safe="-_.").rstrip(". ") or "_")
    return "/".join(encoded)


class StaticHTML(HTMLParser):
    def __init__(self):
        super().__init__()
        self.references = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        keys = {"script": ["src"], "img": ["src"], "source": ["src"],
                "video": ["src", "poster"], "audio": ["src"], "input": ["src"]}.get(tag, [])
        if tag == "link" and set(a.get("rel", "").split()) & {"preload", "modulepreload", "stylesheet", "icon", "apple-touch-icon", "manifest"}:
            keys = ["href"]
        self.references.extend(a[k] for k in keys if a.get(k))
        if tag in ("img", "source") and a.get("srcset"):
            self.references.extend(x.strip().split()[0] for x in a["srcset"].split(",") if x.strip())


def string_value(token):
    if token.startswith('"'):
        try:
            return json.loads(token)
        except ValueError:
            pass
    value = token[1:-1]
    value = re.sub(r"\\u([0-9a-fA-F]{4})", lambda m: chr(int(m[1], 16)), value)
    value = re.sub(r"\\x([0-9a-fA-F]{2})", lambda m: chr(int(m[1], 16)), value)
    return re.sub(r"\\([/\\'\"])", r"\1", value)


def static_literal(value):
    if not isinstance(value, str) or not value or len(value) > 2048:
        return False
    if any(c.isspace() for c in value) or any(c in value for c in ("<", ">", "{", "}", "\\")):
        return False
    p = url.urlsplit(value)
    if p.scheme and p.scheme not in ("http", "https"):
        return False
    return bool(STATIC.search(p.path)) and (not p.path.startswith(".") or p.path.startswith(("./", "../")))


def unpack_modules(text):
    """Parse the site's JSON array transport without eval or JavaScript execution."""
    match = PACK_START.search(text)
    if not match:
        raise ValueError("script pack has no supported JSON module array")
    entries, _ = json.JSONDecoder().raw_decode(text[match.start(1):])
    if not isinstance(entries, list) or not entries:
        raise ValueError("empty module array")
    for entry in entries:
        if not isinstance(entry, list) or len(entry) != 2 or not all(isinstance(x, str) for x in entry):
            raise ValueError("unsupported module entry")
        validate_path(entry[0])
    return entries


class ScopedRedirect(urllib.request.HTTPRedirectHandler):
    def __init__(self, allowed):
        self.allowed = allowed

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        newurl = normalize(url.urljoin(req.full_url, newurl))
        if origin(newurl) not in self.allowed:
            raise ValueError("redirect outside configured origins")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


class Fetcher:
    def __init__(self, config):
        self.config = config
        self.allowed = set(config["allowed_origins"])

    def __call__(self, address):
        address = normalize(address)
        if origin(address) not in self.allowed:
            raise ValueError("origin not configured")
        for attempt in range(3):
            try:
                req = urllib.request.Request(address, headers={
                    "User-Agent": "Erbium-Public-Snapshot/1.0", "Accept-Encoding": "identity",
                    "Cache-Control": "no-cache", "Pragma": "no-cache"})
                opener = urllib.request.build_opener(ScopedRedirect(self.allowed))
                with opener.open(req, timeout=self.config["timeout_seconds"]) as response:
                    limit = self.config["max_file_bytes"]
                    raw = response.read(limit + 1)
                    if len(raw) > limit:
                        raise ValueError("file size limit exceeded")
                    encoding = response.headers.get("Content-Encoding", "").lower()
                    if encoding == "gzip":
                        with gzip.GzipFile(fileobj=io.BytesIO(raw)) as stream:
                            body = stream.read(limit + 1)
                    elif encoding == "deflate":
                        decoder = zlib.decompressobj()
                        body = decoder.decompress(raw, limit + 1)
                        if decoder.unconsumed_tail or not decoder.eof:
                            raise ValueError("decoded file size limit exceeded or incomplete stream")
                    elif encoding in ("", "identity"):
                        body = raw
                    else:
                        raise ValueError(f"unsupported content encoding: {encoding}")
                    if len(body) > limit:
                        raise ValueError("decoded file size limit exceeded")
                    return {"url": address, "final_url": normalize(response.url), "status": response.status,
                            "bytes": len(body), "sha256": digest(body),
                            "content_type": response.headers.get("Content-Type", ""),
                            "headers": {k: v for k, v in response.headers.items() if k.lower() in
                                        {"date", "etag", "last-modified", "content-type", "content-encoding", "cache-control"}}}, body
            except (urllib.error.URLError, TimeoutError, OSError) as exc:
                if isinstance(exc, urllib.error.HTTPError):
                    exc.close()
                    if exc.code < 500 and exc.code != 429:
                        raise
                if attempt == 2:
                    raise
                time.sleep(0.5 * (attempt + 1))


class Snapshot:
    """Read a directory, manifest.json or ZIP without extracting the archive."""
    def __init__(self, path):
        self.path = Path(path).resolve()
        self.archive = None
        if self.path.is_file() and zipfile.is_zipfile(self.path):
            self.archive = zipfile.ZipFile(self.path)
            self.manifest = json.loads(self.archive.read("manifest.json"))
        else:
            if self.path.is_file():
                self.path = self.path.parent
            self.manifest = read_json(self.path / "manifest.json")
        if self.manifest.get("schema_version") != 1:
            raise ValueError("unsupported snapshot schema")

    def read(self, entry):
        storage = entry["storage"]
        validate_path(storage)
        if not self.archive and not (self.path / storage).resolve().is_relative_to(self.path):
            raise ValueError("snapshot storage escapes directory")
        body = self.archive.read(storage) if self.archive else (self.path / storage).read_bytes()
        if digest(body) != entry["sha256"]:
            raise ValueError(f"snapshot checksum mismatch: {entry['key']}")
        return body

    def verify(self):
        for entry in self.manifest["resources"] + self.manifest["modules"]:
            self.read(entry)

    def close(self):
        if self.archive:
            self.archive.close()


class Capture:
    def __init__(self, config, directory, fetcher=None):
        self.config, self.directory = config, directory
        self.fetch = fetcher or Fetcher(config)
        self.game_base = None
        self.pending, self.active, self.resources, self.modules = {}, {}, {}, {}
        self.seen, self.excluded = set(), set()
        self.failures, self.discovery_errors = [], []
        self.total, self.limit_hit = 0, False

    def key(self, address):
        p = url.urlsplit(address)
        if self.game_base and address.startswith(self.game_base):
            key = "game/" + p.path[len(url.urlsplit(self.game_base).path):]
        else:
            key = "external/" + p.netloc + p.path
        if p.query:
            key += "__query_" + digest(p.query.encode())[:16]
        return safe_path(key)

    def enqueue(self, reference, base, required, source):
        if not reference or reference.startswith(("data:", "blob:", "#", "javascript:")):
            return
        try:
            address = normalize(url.urljoin(base, reference))
        except ValueError:
            self.excluded.add((str(reference)[:300], "invalid URL"))
            return
        p = url.urlsplit(address)
        if origin(address) not in self.config["allowed_origins"]:
            self.excluded.add((address, "origin outside configured scope"))
            return
        if "/api/" in p.path or not STATIC.search(p.path):
            self.excluded.add((address, "not a static resource"))
            return
        if address in self.seen:
            if required and address in self.resources:
                self.resources[address]["required"] = True
            if required and address in self.active:
                self.active[address]["required"] = True
            for failure in self.failures:
                if required and failure["url"] == address:
                    failure["required"] = True
            return
        if address in self.pending:
            self.pending[address]["required"] |= required
            return
        if len(self.seen) + len(self.pending) >= self.config["max_resources"]:
            self.limit_hit = True
            self.excluded.add((address, "resource count limit"))
            return
        self.pending[address] = {"required": required, "source": source}

    def save(self, metadata, body, required, source, key=None):
        if self.total + len(body) > self.config["max_total_bytes"]:
            self.limit_hit = True
            raise ValueError("total snapshot size limit exceeded")
        self.total += len(body)
        key = key or self.key(metadata["url"])
        storage = "files/" + key
        target = self.directory / storage
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(body)
        self.resources[metadata["url"]] = dict(metadata, key=key, storage=storage, required=required, discovered_from=source)

    def scan(self, body, address, logical_path=None):
        extension = Path(url.urlsplit(address).path).suffix.lower()
        if extension not in TEXT:
            return
        text = body.decode("utf-8", errors="replace")
        if extension == ".html":
            parser = StaticHTML()
            parser.feed(text)
            for reference in parser.references:
                self.enqueue(reference, address, True, logical_path or address)
        if extension in (".css", ".html"):
            for match in CSS_URL.finditer(text):
                self.enqueue(match[1] or match[2], address, True, logical_path or address)
        if extension in (".json", ".webmanifest"):
            try:
                document = json.loads(text)
            except ValueError as exc:
                self.discovery_errors.append({"url": address, "error": str(exc)})
                return
            if isinstance(document, dict) and isinstance(document.get("mods"), list):
                for mod in document["mods"]:
                    if not isinstance(mod, dict) or not re.fullmatch(r"[a-zA-Z0-9_-]+", str(mod.get("id", ""))):
                        self.discovery_errors.append({"url": address, "error": "invalid mod manifest entry"})
                        continue
                    for reference in mod.get("files", []):
                        self.enqueue(reference, url.urljoin(address, mod["id"] + "/"), True, address)
            else:
                def walk(node):
                    if isinstance(node, str) and static_literal(node):
                        self.enqueue(node, address, True, address)
                    elif isinstance(node, dict):
                        for value in node.values():
                            walk(value)
                    elif isinstance(node, list):
                        for value in node:
                            walk(value)
                walk(document)
            return
        if re.search(r"/js/pack[0-9]+\.js$", url.urlsplit(address).path):
            try:
                for module_key, code in unpack_modules(text):
                    blob = code.encode("utf-8")
                    storage = "modules/" + safe_path(module_key)
                    existing = self.modules.get(module_key)
                    if existing and existing["sha256"] != digest(blob):
                        raise ValueError(f"duplicate module with different contents: {module_key}")
                    target = self.directory / storage
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(blob)
                    self.modules[module_key] = {"key": module_key, "storage": storage, "sha256": digest(blob),
                                                "bytes": len(blob), "pack": self.key(address)}
                    self.scan(blob, url.urljoin(self.game_base, module_key), module_key)
            except (ValueError, TypeError) as exc:
                self.discovery_errors.append({"url": address, "error": str(exc)})
            return
        if extension in (".js", ".mjs", ".html"):
            for match in STRINGS.finditer(text):
                value = string_value(match[0])
                if static_literal(value):
                    base = self.game_base if address.startswith(self.game_base) else address
                    self.enqueue(value, base, False, logical_path or address)
            imports = re.compile(r"(?:\bimport\s*(?:\(|[^;\n]*?\bfrom\s*)?|\bexport[^;\n]*?\bfrom\s*|\bnew\s+URL\s*\()(['\"])([^'\"]+)\1")
            for match in imports.finditer(text):
                if static_literal(match[2]):
                    self.enqueue(match[2], address, True, logical_path or address)

    def run(self):
        started = dt.datetime.now(dt.timezone.utc).isoformat()
        entry_meta, entry_body = self.fetch(self.config["entry_url"])
        candidates = re.findall(self.config["game_url_pattern"], entry_body.decode("utf-8", errors="replace"))
        game_meta, game_body = self.fetch(candidates[0] if candidates else self.config["fallback_game_url"])
        final = game_meta["final_url"]
        if not re.fullmatch(self.config["game_url_pattern"], final):
            raise ValueError("entry did not resolve to a configured game URL")
        self.game_base = final.rsplit("/", 1)[0] + "/"
        self.directory.mkdir(parents=True, exist_ok=False)
        self.save(entry_meta, entry_body, True, "entry", "platform/index.html")
        self.save(game_meta, game_body, True, "entry", "game/index.html")
        self.seen.update((entry_meta["url"], game_meta["url"], final))
        self.scan(entry_body, entry_meta["final_url"])
        self.scan(game_body, final)
        for seed in self.config.get("seed_paths", []):
            self.enqueue(seed, self.game_base, True, "configured seed")
        with concurrent.futures.ThreadPoolExecutor(max_workers=self.config["workers"]) as pool:
            while self.pending:
                batch, self.pending = self.pending, {}
                self.active = batch
                self.seen.update(batch)
                futures = {pool.submit(self.fetch, address): (address, info) for address, info in sorted(batch.items())}
                for future in concurrent.futures.as_completed(futures):
                    address, info = futures[future]
                    try:
                        metadata, body = future.result()
                        if address.startswith(self.game_base) and not metadata["final_url"].startswith(self.game_base):
                            raise ValueError("game build changed during capture")
                        self.save(metadata, body, info["required"], info["source"])
                        self.scan(body, metadata["final_url"])
                    except Exception as exc:
                        self.failures.append({"url": address, "required": info["required"],
                                              "discovered_from": info["source"], "error": str(exc)})
                self.active = {}
                print(f"Captured {len(self.resources)} resources, {self.total:,} bytes; pending {len(self.pending)}", flush=True)
        consistency = []
        for entry in list(self.resources.values()):
            path = url.urlsplit(entry["final_url"]).path
            if entry["key"] == "game/index.html" or re.search(r"/(?:pack[0-9]+\.js|mods/index\.json)$", path):
                try:
                    metadata, _ = self.fetch(entry["final_url"])
                    okay = metadata["sha256"] == entry["sha256"] and metadata["final_url"] == entry["final_url"]
                    consistency.append({"key": entry["key"], "stable": okay})
                except Exception as exc:
                    consistency.append({"key": entry["key"], "stable": False, "error": str(exc)})
        # The public entry itself must still point at the same release after the crawl.
        try:
            _, end_body = self.fetch(self.config["entry_url"])
            end_urls = re.findall(self.config["game_url_pattern"], end_body.decode("utf-8", "replace"))
            consistency.append({"key": "platform/release-pointer", "stable": not end_urls or end_urls[0] == final})
        except Exception as exc:
            consistency.append({"key": "platform/release-pointer", "stable": False, "error": str(exc)})
        complete = not (self.limit_hit or self.discovery_errors or any(x["required"] for x in self.failures)
                        or any(not x["stable"] for x in consistency))
        manifest = {"schema_version": 1, "id": self.directory.name, "started_at": started,
                    "finished_at": dt.datetime.now(dt.timezone.utc).isoformat(), "game_url": final,
                    "game_version": re.search(r"-v([0-9]+)/", final)[1],
                    "entry_discovery": "current entry" if candidates else "fallback URL resolved by HTTP redirects",
                    "scope": "Public entry, declared static dependencies, all mod-manifest files, inferred complete static URL literals on configured origins; no JavaScript execution or APIs",
                    "tool_sha256": digest(Path(__file__).read_bytes()),
                    "complete_declared_graph": complete, "limit_hit": self.limit_hit,
                    "entity_bytes": self.total, "config": self.config,
                    "resources": sorted(self.resources.values(), key=lambda x: x["key"]),
                    "modules": sorted(self.modules.values(), key=lambda x: x["key"]),
                    "failures": sorted(self.failures, key=lambda x: x["url"]),
                    "excluded": [{"url": a, "reason": b} for a, b in sorted(self.excluded)],
                    "discovery_errors": self.discovery_errors, "consistency_checks": consistency,
                    "limitations": ["Not a mirror of undiscoverable server files or server-side code.",
                                    "Dynamic URL construction may require additional configured seed_paths.",
                                    "Inferred URLs that fail are recorded, not silently discarded.",
                                    "No conclusion about runtime detection, accounts, or server rules."]}
        write_json(self.directory / "manifest.json", manifest)
        return manifest


def changed_details(before, after, old, new, output):
    a, b = before.read(old), after.read(new)
    start = 0
    while start < min(len(a), len(b)) and a[start] == b[start]:
        start += 1
    suffix = 0
    while suffix < min(len(a), len(b)) - start and a[-1-suffix] == b[-1-suffix]:
        suffix += 1
    details = {"first_difference_byte": start, "old_changed_span_bytes": len(a)-start-suffix,
               "new_changed_span_bytes": len(b)-start-suffix, "old_bytes": len(a), "new_bytes": len(b)}
    if Path(old["key"]).suffix.lower() in TEXT:
        try:
            ta, tb = a.decode("utf-8"), b.decode("utf-8")
        except UnicodeDecodeError:
            return details
        output.parent.mkdir(parents=True, exist_ok=True)
        if max(len(a), len(b)) <= 2_000_000 and max(map(len, ta.splitlines() + tb.splitlines()), default=0) < 4000:
            patch = "".join(difflib.unified_diff(ta.splitlines(keepends=True), tb.splitlines(keepends=True),
                                                fromfile="before/"+old["key"], tofile="after/"+new["key"]))
            if len(patch.encode("utf-8")) <= 262144:
                output.write_text(patch, encoding="utf-8")
                details["diff_format"] = "unified"
                return details
        end_a, end_b = len(a)-suffix, len(b)-suffix
        excerpt = {"key": old["key"], **details, "format": "bounded byte context, not a complete patch",
                   "before": a[max(0,start-100):min(len(a),start+300)].decode("utf-8", "replace"),
                   "after": b[max(0,start-100):min(len(b),start+300)].decode("utf-8", "replace"),
                   "before_tail": a[max(start,end_a-100):min(len(a),end_a+100)].decode("utf-8", "replace"),
                   "after_tail": b[max(start,end_b-100):min(len(b),end_b+100)].decode("utf-8", "replace")}
        output.write_text(json.dumps(excerpt, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
        details["diff_format"] = "bounded-context"
    return details


def compare(before, after, directory):
    directory.mkdir(parents=True, exist_ok=True)
    report = {"schema_version": 1, "before": str(before.path), "after": str(after.path),
              "before_version": before.manifest["game_version"], "after_version": after.manifest["game_version"],
              "both_complete": all(x.manifest["complete_declared_graph"] for x in (before, after)),
              "resources": {}, "modules": {}}
    for group in ("resources", "modules"):
        left = {x["key"]: x for x in before.manifest[group]}
        right = {x["key"]: x for x in after.manifest[group]}
        missing = "no_longer_referenced" if report["both_complete"] else "not_observed"
        result = {"added": sorted(right.keys()-left.keys()), missing: sorted(left.keys()-right.keys()), "unchanged": [], "changed": []}
        for key in sorted(left.keys() & right.keys()):
            old, new = left[key], right[key]
            if old["sha256"] == new["sha256"]:
                result["unchanged"].append(key)
                continue
            relative = "diffs/" + group + "-" + digest(key.encode())[:16] + ".diff"
            detail = changed_details(before, after, old, new, directory / relative)
            change = {"key": key, "old_sha256": old["sha256"], "new_sha256": new["sha256"], **detail}
            if (directory / relative).exists():
                change["diff"] = relative
            result["changed"].append(change)
        report[group] = result
    write_json(directory / "comparison.json", report)
    lines = ["# 网站快照对比", "", f"版本：{report['before_version']} → {report['after_version']}", "",
             f"两份快照的已声明静态资源图均完整：{report['both_complete']}", "",
             "文件变化不等于功能变化；静态代码变化也不能直接证明服务端规则变化。", ""]
    for group, title in (("resources", "资源"), ("modules", "解包模块")):
        result = report[group]
        lines.extend([f"## {title}", "", f"变化 {len(result['changed'])}；新增 {len(result['added'])}；"
                      f"未再引用/未观察到 {len(result.get('no_longer_referenced', result.get('not_observed', [])))}；"
                      f"相同 {len(result['unchanged'])}。", ""])
        for item in result["changed"]:
            lines.append(f"- {item['key']}：{item['old_bytes']} → {item['new_bytes']} 字节；首处差异偏移 {item['first_difference_byte']}。"
                         + (f" [差异]({item['diff']})" if "diff" in item else ""))
        for label in ("added", "no_longer_referenced", "not_observed"):
            for key in result.get(label, []):
                lines.append(f"- {label}: {key}")
        lines.append("")
    (directory / "report.md").write_text("\n".join(lines)+"\n", encoding="utf-8")
    return report


def archive_snapshot(directory, destination):
    if destination.exists():
        raise FileExistsError(f"archive already exists: {destination}")
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_name(destination.name+".partial")
    with zipfile.ZipFile(temporary, "x", zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for file in sorted(directory.rglob("*")):
            if file.is_file() and "comparison" not in file.relative_to(directory).parts:
                archive.write(file, file.relative_to(directory).as_posix())
    with contextlib.closing(Snapshot(temporary)) as snapshot:
        snapshot.verify()
    temporary.rename(destination)


@contextlib.contextmanager
def capture_lock(root):
    root.mkdir(parents=True, exist_ok=True)
    path = root / "capture.lock"
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
    try:
        os.write(fd, str(os.getpid()).encode())
        os.close(fd)
        yield
    finally:
        path.unlink(missing_ok=True)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, default=REPO/"tools/site-snapshot.json")
    parser.add_argument("--root", type=Path, help="local snapshot directory")
    parser.add_argument("--previous", type=Path, help="previous directory, manifest or ZIP; default: automatic")
    parser.add_argument("--archive", type=Path, help="write a verified ZIP after a complete capture; never overwrite")
    parser.add_argument("--export-manifest", type=Path, help="also copy new manifest to a nonexisting path")
    parser.add_argument("--compare", nargs=2, metavar=("BEFORE", "AFTER"), type=Path, help="offline comparison only")
    parser.add_argument("--report-dir", type=Path, help="output directory for an offline comparison")
    parser.add_argument("--verify", type=Path, help="offline snapshot checksum verification")
    args = parser.parse_args(argv)
    if args.verify:
        with contextlib.closing(Snapshot(args.verify)) as snapshot:
            snapshot.verify()
            print(f"Verified: {len(snapshot.manifest['resources'])} resources, {len(snapshot.manifest['modules'])} modules")
        return 0
    if args.compare:
        if not args.report_dir:
            parser.error("--compare requires --report-dir")
        with contextlib.closing(Snapshot(args.compare[0])) as before, contextlib.closing(Snapshot(args.compare[1])) as after:
            before.verify()
            after.verify()
            compare(before, after, args.report_dir)
        print(f"Report: {args.report_dir / 'report.md'}")
        return 0
    config = read_json(args.config)
    root = (args.root or REPO/config["snapshot_root"]).resolve()
    with capture_lock(root):
        pointer = root / "latest.json"
        previous = args.previous
        if previous is None and pointer.exists():
            state = read_json(pointer)
            validate_path(state["snapshot"])
            previous = root / state["snapshot"]
            if digest((previous/"manifest.json").read_bytes()) != state["manifest_sha256"]:
                raise ValueError("latest manifest checksum mismatch")
        fallback = REPO/config["baseline_archive"]
        if previous is None and fallback.exists():
            previous = fallback
        if previous:
            with contextlib.closing(Snapshot(previous)) as snapshot:
                snapshot.verify()
        for target in (args.archive, args.export_manifest):
            if target and target.exists():
                raise FileExistsError(f"output already exists: {target}")
        identity = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")+"-"+uuid.uuid4().hex[:8]
        directory = root / identity
        manifest = Capture(config, directory).run()
        with contextlib.closing(Snapshot(directory)) as snapshot:
            snapshot.verify()
        if previous:
            with contextlib.closing(Snapshot(previous)) as before, contextlib.closing(Snapshot(directory)) as after:
                result = compare(before, after, directory/"comparison")
            print(f"Changed: {len(result['resources']['changed'])} resources, {len(result['modules']['changed'])} modules")
            print(f"Report: {directory / 'comparison/report.md'}")
        print(f"Snapshot: {directory}")
        print(f"Game: v{manifest['game_version']}; resources: {len(manifest['resources'])}; modules: {len(manifest['modules'])}")
        print(f"Failures: {len(manifest['failures'])}; declared graph complete: {manifest['complete_declared_graph']}")
        if not manifest["complete_declared_graph"]:
            print("Capture incomplete; latest.json and baseline archive were NOT updated.", file=sys.stderr)
            return 2
        if args.archive:
            archive_snapshot(directory, args.archive)
            print(f"Archive: {args.archive}")
        if args.export_manifest:
            write_json(args.export_manifest, manifest)
        temporary = pointer.with_suffix(".tmp")
        write_json(temporary, {"snapshot": identity, "game_version": manifest["game_version"], "manifest_sha256": digest((directory/"manifest.json").read_bytes())})
        temporary.replace(pointer)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, KeyError, zipfile.BadZipFile) as error:
        print(f"Snapshot failed: {error}", file=sys.stderr)
        sys.exit(1)
