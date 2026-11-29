"""Select Simplified Chinese faces by name, preserving single-font defaults.

Pillow accepts a collection index. Consumers without an index (drawtext and
matplotlib) use an atomically cached single-font copy of the selected face.
The source font is never modified. fontTools is loaded only for collections.
"""
from __future__ import annotations

import hashlib
import os
from functools import lru_cache
from pathlib import Path
import re
import struct
import tempfile


def _identity(path) -> tuple[str, int, int]:
    source = Path(path).expanduser().resolve()
    stat = source.stat()
    return str(source), stat.st_mtime_ns, stat.st_size


@lru_cache(maxsize=64)
def _face(identity: tuple[str, int, int]) -> tuple[int, str]:
    path = identity[0]
    with open(path, "rb") as stream:
        header = stream.read(12)
    if header[:4] != b"ttcf":
        return 0, ""
    if len(header) != 12:
        raise OSError("Invalid font collection header")
    count = struct.unpack(">I", header[8:12])[0]
    if not 1 <= count <= 256:
        raise OSError("Invalid font collection face count")
    from fontTools.ttLib import TTFont
    for index in range(count):
        with TTFont(path, fontNumber=index, lazy=True) as font:
            for name_id in (16, 1):
                for record in font["name"].names:
                    if record.nameID != name_id:
                        continue
                    try:
                        family = record.toUnicode().strip()
                    except (UnicodeError, LookupError):
                        continue
                    if re.search(r"\bSC$", family, re.I):
                        return index, family
    return 0, ""


def font_face_index(path) -> int:
    return _face(_identity(path))[0]


def pillow_font(path, size: int):
    from PIL import ImageFont
    identity = _identity(path)
    return ImageFont.truetype(identity[0], size, index=_face(identity)[0])


def _cache_root() -> Path:
    explicit = os.environ.get("EASEL_FONT_CACHE")
    if explicit:
        return Path(explicit).expanduser()
    base = os.environ.get("LOCALAPPDATA") if os.name == "nt" else os.environ.get("XDG_CACHE_HOME")
    return (Path(base) if base else Path.home() / ".cache") / "easel" / "font-faces"


def single_font_path(path) -> str:
    """Return a usable face-zero file; extract only when SC is a nonzero face."""
    identity = _identity(path)
    index, family = _face(identity)
    if index == 0:
        return identity[0]
    from fontTools.ttLib import TTFont, TTLibError
    digest = hashlib.sha256(repr((identity, index)).encode("utf-8", errors="surrogatepass")).hexdigest()
    cache = _cache_root()
    cache.mkdir(parents=True, exist_ok=True, mode=0o700)
    with TTFont(identity[0], fontNumber=index, lazy=True, recalcBBoxes=False, recalcTimestamp=False) as font:
        suffix = ".otf" if font.sfntVersion == "OTTO" else ".ttf"
        target = cache / (digest + suffix)
        if target.is_symlink():
            raise OSError("Font cache entry must not be a symbolic link")
        if target.is_file():
            try:
                with TTFont(target, lazy=True) as cached:
                    names = cached["name"]
                    if family in (names.getDebugName(16), names.getDebugName(1)):
                        return str(target)
            except (OSError, TTLibError, ValueError):
                pass
        fd, temporary = tempfile.mkstemp(prefix=".face-", suffix=suffix, dir=cache)
        try:
            with os.fdopen(fd, "wb") as stream:
                font.save(stream)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, target)
        finally:
            Path(temporary).unlink(missing_ok=True)
    return str(target)


def drawtext_font(path) -> str:
    """Escape a fontfile through both FFmpeg filter and option parsing layers."""
    value = Path(single_font_path(path)).as_posix()
    def escape(text, chars):
        return "".join("\\" + char if char in chars else char for char in text)
    return "fontfile=" + escape(escape(value, "\\':"), "\\'[],;")
