"""Bounded inspection of local wheel files. Do not extract or import their contents."""

from __future__ import annotations

import hashlib
import os
import re
import stat
import struct
import unicodedata
import zlib
from collections.abc import Iterator
from dataclasses import dataclass
from email.parser import BytesHeaderParser
from pathlib import Path
from typing import BinaryIO
from zipfile import ZIP_DEFLATED, ZIP_STORED, BadZipFile, ZipFile, ZipInfo

from packaging.tags import Tag
from packaging.utils import canonicalize_name
from packaging.version import Version

from .model import identity, require
from .sources import MAX_METADATA

MAX_ARCHIVE = 1024**3
MAX_UNPACKED = 2 * 1024**3
MAX_ENTRIES = 16_384
MAX_DIRECTORY = 8 * 1024**2
CHUNK = 256 * 1024
ZIP64 = "Unsupported ZIP64 wheel. Use ZIP32 headers, descriptors and directory."


@dataclass(frozen=True)
class Member:
    path: str
    size: int
    packed: int
    sha256: str


@dataclass(frozen=True)
class Wheel:
    project: str
    tags: frozenset[Tag]
    info: dict
    files: dict[str, Member]


def _extra_fields(data: bytes) -> None:
    """Check both local and central fields. They need not contain the same records."""
    pos = 0
    while pos < len(data):
        require(pos + 4 <= len(data), "Truncated ZIP extra field")
        kind, width = struct.unpack_from("<HH", data, pos)
        require(kind != 1, ZIP64)
        pos += 4 + width
    require(pos == len(data), "Invalid ZIP extra field")


def _directory(stream: BinaryIO, size: int) -> tuple[int, int]:
    """Bound the central directory before zipfile allocates it, including any EOCD comment."""
    trailer = 65535 + 22 + 20  # Maximum comment, EOCD and possible ZIP64 locator
    stream.seek(max(0, size - trailer))
    tail = stream.read(trailer)
    index = tail.rfind(b"PK\x05\x06")
    require(0 <= index <= len(tail) - 22, "Invalid ZIP directory")
    _, disk, start, count, total, length, offset, comment = struct.unpack_from(
        "<4s4H2IH", tail, index
    )
    require(
        0xFFFF not in (disk, start, count, total)
        and 0xFFFFFFFF not in (length, offset)
        and (index < 20 or tail[index - 20 : index - 16] != b"PK\x06\x07"),
        ZIP64,
    )
    require(
        disk == start == 0
        and count == total
        and offset + length + 22 + comment == size
        and index + 22 + comment == len(tail),
        "Expected a single-volume wheel without trailing data",
    )
    require(0 < total <= MAX_ENTRIES and length <= MAX_DIRECTORY, "Wheel directory exceeds limits")
    # zipfile walks until the directory ends, regardless of the declared entry count.
    stream.seek(offset)
    directory = stream.read(length)
    pos = 0
    for _ in range(total):
        require(directory[pos : pos + 4] == b"PK\x01\x02", "Invalid wheel directory record")
        packed, size, name, extra, note, disk, local = struct.unpack_from(
            "<IIHHHH6xI", directory, pos + 20
        )
        require(0xFFFFFFFF not in (packed, size, local) and disk != 0xFFFF, ZIP64)
        pos += 46 + name
        _extra_fields(directory[pos : pos + extra])
        pos += extra + note
    require(pos == len(directory) == length, "Wheel directory size mismatch")
    return total, offset


def _path(entry: ZipInfo) -> str:
    path = entry.filename
    parts = path.removesuffix("/").split("/")
    require(
        entry.orig_filename == path
        and len(path.encode("utf-8")) <= 512
        and "\\" not in path
        and ":" not in path
        and all(part not in {"", ".", ".."} for part in parts)
        and not any(unicodedata.category(c) in {"Cc", "Cf", "Zl", "Zp"} for c in path),
        "Unsafe or oversized member path in wheel",
    )
    mode = stat.S_IFMT(entry.external_attr >> 16)
    require(
        mode in (0, stat.S_IFDIR if entry.is_dir() else stat.S_IFREG)
        and not (entry.is_dir() and entry.file_size),
        "Expected regular files and directories in wheel",
    )
    require(not entry.flag_bits & 0x2061, "Encrypted or patched wheel members are unsupported")
    require(entry.volume == 0, "Expected all wheel members on one volume")
    require(entry.flag_bits & 0x800 or path.isascii(), "Expected UTF-8 member names")
    require(
        entry.compress_type in (ZIP_DEFLATED, ZIP_STORED)
        and (entry.compress_type != ZIP_STORED or entry.file_size == entry.compress_size),
        "Unsupported or inconsistent wheel compression",
    )
    return path


def _layout(archive: ZipFile, size: int, count: int, project: str, version: Version) -> str:
    entries = archive.infolist()
    require(len(entries) == count, "Wheel directory count mismatch")
    require(sum(e.compress_size for e in entries) <= size, "Invalid packed sizes in wheel")
    require(sum(e.file_size for e in entries) <= MAX_UNPACKED, "Wheel expands beyond 2 GiB")
    seen = set()
    metadata = set()
    for entry in entries:
        path = _path(entry)
        require(path not in seen, "Duplicate member path in wheel")
        seen.add(path)
        root, sep, _ = path.partition("/")
        if sep and root.endswith(".dist-info"):
            metadata.add(root)
    # Directory records have a trailing slash. A slashless prefix matching
    # another record means a file is being used as a directory.
    for path in seen:
        require(
            all(path[:i] not in seen for i, char in enumerate(path) if char == "/"),
            "Conflicting file and directory paths in wheel",
        )
    require(len(metadata) == 1, "Expected one .dist-info directory")
    root = metadata.pop()
    try:
        name, text = root.removesuffix(".dist-info").split("-", 1)
        valid = canonicalize_name(name, validate=True) == project and Version(text) == version
    except ValueError:
        valid = False
    require(valid, "Wheel .dist-info directory disagrees with filename")
    require(
        all(f"{root}/{name}" in seen for name in ("WHEEL", "METADATA", "RECORD")),
        "Expected METADATA, WHEEL and RECORD in .dist-info",
    )
    return root


def _headers(payload: bytes, name: str):
    message = BytesHeaderParser().parsebytes(payload)
    require(not message.defects, f"Malformed {name} headers")
    return message


def _validate_headers(
    headers: dict[str, bytes], project: str, version: Version, tags: frozenset[Tag]
) -> None:
    meta = _headers(headers["METADATA"], "METADATA")
    wheel = _headers(headers["WHEEL"], "WHEEL")
    try:
        [name] = meta.get_all("Name", [])
        [text] = meta.get_all("Version", [])
        valid = (
            len(str(text)) <= 512
            and canonicalize_name(str(name).strip(), validate=True) == project
            and Version(str(text).strip()) == version
        )
    except ValueError:
        valid = False
    require(valid, "Wheel METADATA disagrees with filename")
    formats = wheel.get_all("Wheel-Version", [])
    require(
        len(formats) == 1 and re.fullmatch(r"1\.\d+", str(formats[0]).strip(), re.ASCII),
        "Expected Wheel-Version 1.x",
    )
    declared = wheel.get_all("Tag", [])
    require(0 < len(declared) <= 512, "Expected compatibility tags in WHEEL")
    actual = set()
    for part in declared:
        part = str(part).strip()
        require(re.fullmatch(r"[\w.]+-[\w.]+-[\w.]+", part, re.ASCII), "Invalid tag in WHEEL")
        try:
            _, _, values = identity(f"x-1-{part}.whl")
        except ValueError:
            raise ValueError("Invalid tag in WHEEL") from None
        require(values <= tags, "WHEEL tags disagree with filename")
        actual.update(values)
    require(actual == tags, "WHEEL tags disagree with filename")


def _chunks(stream: BinaryIO, entry: ZipInfo, end: int) -> Iterator[bytes]:
    # ZipExtFile stops at the *declared* size. A truncated prefix can match
    # its own CRC even if the compressed stream expands to something larger.
    stream.seek(entry.header_offset)
    sig, _, flags, method, _, _, crc, packed, size, name, extra = struct.unpack(
        "<4s5H3I2H", stream.read(30)
    )
    require(0xFFFFFFFF not in (packed, size), ZIP64)
    require(
        sig == b"PK\x03\x04"
        and flags == entry.flag_bits
        and method == entry.compress_type
        and name <= 512
        and stream.read(name) == entry.filename.encode("utf-8"),
        "Inconsistent local ZIP header",
    )
    if not flags & 8:  # Streaming writers put these fields after the payload.
        require(
            (crc, packed, size) == (entry.CRC, entry.compress_size, entry.file_size),
            "Inconsistent local ZIP sizes or CRC",
        )
    left = entry.compress_size
    require(stream.tell() + extra + left <= end, "Overlapping wheel members")
    _extra_fields(stream.read(extra))
    inflater = zlib.decompressobj(-15) if method == ZIP_DEFLATED else None
    while left:
        data = stream.read(min(left, CHUNK))
        require(data, "Truncated wheel member")
        left -= len(data)
        if inflater is None:
            yield data
        else:
            while data:
                yield inflater.decompress(data, CHUNK)
                require(not inflater.unused_data, "Trailing bytes in DEFLATE stream")
                data = inflater.unconsumed_tail
    if inflater is not None:
        while data := inflater.decompress(b"", CHUNK):
            yield data
        require(inflater.eof, "Truncated DEFLATE stream")
    if flags & 8:
        descriptor = stream.read(min(24, end - stream.tell()))
        signature = b"PK\x07\x08"
        wide = struct.pack("<IQQ", entry.CRC, entry.compress_size, entry.file_size)
        require(not descriptor.startswith((wide, signature + wide)), ZIP64)
        fields = struct.pack("<3I", entry.CRC, entry.compress_size, entry.file_size)
        require(
            descriptor.startswith((fields, signature + fields)),
            "Inconsistent ZIP data descriptor",
        )


def _members(
    stream: BinaryIO,
    archive: ZipFile,
    end: int,
    root: str,
    project: str,
    version: Version,
    tags: frozenset[Tag],
) -> dict[str, Member]:
    files = {}
    headers = {}
    data = root.removesuffix(".dist-info") + ".data"
    entries = sorted(archive.infolist(), key=lambda e: e.header_offset)
    for index, entry in enumerate(entries):
        path = entry.filename
        directory, _, rest = path.partition("/")
        header = directory == root and rest in ("METADATA", "WHEEL")
        if header:
            require(entry.file_size <= MAX_METADATA, "Wheel metadata exceeds 4 MiB")
        digest = hashlib.sha256()
        buffer = bytearray()
        length = crc = 0
        boundary = entries[index + 1].header_offset if index + 1 < len(entries) else end
        for chunk in _chunks(stream, entry, boundary):
            length += len(chunk)
            require(length <= entry.file_size, "Inconsistent uncompressed member size")
            crc = zlib.crc32(chunk, crc)
            digest.update(chunk)
            if header:
                buffer.extend(chunk)
        require(length == entry.file_size, "Truncated wheel member")
        require(crc == entry.CRC, "Wheel member failed its CRC check")
        if entry.is_dir():
            continue
        if header:
            headers[rest] = bytes(buffer)
        # A leading slash can never occur in a real path. This keeps the two
        # version-independent keys disjoint from other package directories.
        key = path
        if rest and directory in (root, data):
            key = ("/.dist-info/" if directory == root else "/.data/") + rest
        files[key] = Member(path, length, entry.compress_size, digest.hexdigest())
    _validate_headers(headers, project, version, tags)
    return files


def read_wheel(path: Path) -> Wheel:
    """Hash the archive and every file from one descriptor. Keep only sizes and digests."""
    require(path.name.endswith(".whl"), "Expected a local .whl file")
    project, version, tags = identity(path.name)
    try:
        require(not path.is_symlink() and path.is_file(), "Expected a regular local .whl file")
        with path.open("rb") as stream:
            before = os.fstat(stream.fileno())
            size = before.st_size
            require(0 < size <= MAX_ARCHIVE, "Expected a nonempty wheel no larger than 1 GiB")
            count, end = _directory(stream, size)
            with ZipFile(stream) as archive:
                root = _layout(archive, size, count, project, version)
                files = _members(stream, archive, end, root, project, version, tags)
            stream.seek(0)
            digest = hashlib.sha256()
            length = 0
            for chunk in iter(lambda: stream.read(CHUNK), b""):
                length += len(chunk)
                require(length <= size, "Wheel changed while reading")
                digest.update(chunk)
            after = os.fstat(stream.fileno())
            require(
                length == size and before.st_mtime_ns == after.st_mtime_ns,
                "Wheel changed while reading",
            )
    except (
        OSError,
        EOFError,
        BadZipFile,
        RuntimeError,
        UnicodeError,
        zlib.error,
        struct.error,
        OverflowError,
    ):
        raise ValueError("Unreadable, unsupported or corrupt local wheel") from None
    info = {
        "filename": path.name,
        "version": str(version),
        "sha256": digest.hexdigest(),
        "size": size,
        "unpacked": sum(member.size for member in files.values()),
        "files": len(files),
    }
    return Wheel(project, tags, info, files)
