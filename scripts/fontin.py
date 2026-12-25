"""Embed unmodified Fontin in the application stylesheet from the publisher's PC TrueType zip."""

import base64
from pathlib import Path
import sys
import zipfile

with zipfile.ZipFile(sys.argv[1]) as archive:
    css = ["/*! A font by Jos Buivenga (exljbris) -> www.exljbris.com */"]
    for face, family, weight in [
        ("Regular", "Fontin", 400),
        ("Bold", "Fontin", 700),
        ("SmallCaps", "Fontin SmallCaps", 400),
    ]:
        source = archive.read("Fontin-" + face + ".ttf")
        if not source.startswith(b"\0\1\0\0"):
            raise ValueError("Expected TrueType font")
        css.append(
            "@font-face {\n  font-family: '"
            + family
            + "';\n  font-weight: "
            + str(weight)
            + ";\n  font-display: swap;\n  src: url('data:font/ttf;base64,"
            + base64.b64encode(source).decode()
            + "') format('truetype');\n}"
        )
    (Path(__file__).resolve().parents[1] / "src/fontin.css").write_text("\n".join(css) + "\n")
