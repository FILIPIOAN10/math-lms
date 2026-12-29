"""The command-line tools print Romanian: a Windows console starts in another encoding."""

import io
from typing import TextIO


def utf8(*streams: TextIO) -> None:
    for stream in streams:
        if isinstance(stream, io.TextIOWrapper):
            stream.reconfigure(encoding="utf-8")
