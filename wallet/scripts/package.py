"""Produce a deterministic extension ZIP with manifest.json at the root."""
from pathlib import Path
import json
import zipfile

root = Path(__file__).resolve().parent.parent
source = root / "dist/chrome"
manifest = json.loads((source / "manifest.json").read_text(encoding="utf-8"))
files = sorted(["manifest.json", "index.html", "app.js", "styles.css", "mark.svg", "access.svg",
                "THIRD_PARTY.txt", *manifest["icons"].values()])
assert files == sorted(p.relative_to(source).as_posix() for p in source.rglob("*") if p.is_file())
archive = root / "artifacts" / f"tomei-wallet-{manifest['version']}-chrome.zip"
archive.parent.mkdir(exist_ok=True)
with zipfile.ZipFile(archive, "w") as z:
    for name in files:
        info = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
        info.create_system = 3
        info.external_attr = 0o100644 << 16
        z.writestr(info, (source / name).read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None
print(archive, archive.stat().st_size, "bytes")
