"""Check live transcript availability without publishing a video's dialogue."""
import json
import os
from pathlib import Path
import re
import time
from urllib.error import HTTPError
from urllib.parse import urlencode, quote
from urllib.request import Request, urlopen

video = os.environ["VIDEO"]
key = os.environ["SUPADATA_API_KEY"]
if not key or not re.fullmatch(r"[\w-]{11}", video, re.ASCII):
    raise SystemExit("Missing API key or invalid video ID")
base = "https://api.supadata.ai/v1/transcript"
address = base + "?" + urlencode(dict(url="https://youtu.be/" + video,
                                      lang="zh", text="false", mode="auto"))
for attempt in range(100):
    try:
        with urlopen(Request(address, headers={"x-api-key": key}), timeout=30) as response:
            data = json.load(response)
    except HTTPError as error:
        if error.code == 429 and attempt < 99:
            time.sleep(5)
            continue
        raise SystemExit(f"Supadata HTTP {error.code}") from None
    result = data.get("result") or data
    chunks = result.get("content")
    if isinstance(chunks, list):
        count = sum(isinstance(c.get("offset"), (int, float)) and
                    bool(re.search(r"[一-鿿]", c.get("text", ""))) for c in chunks)
        if count:
            rows = [{"from": c["offset"] / 1000,
                     "to": (c["offset"] + (c.get("duration") or 0)) / 1000,
                     "content": c["text"]} for c in chunks
                    if isinstance(c.get("offset"), (int, float)) and
                    re.search(r"[一-鿿]", c.get("text", ""))]
            Path("timed-dialogue.json").write_text(json.dumps(rows, ensure_ascii=False))
        print(f"Timed Chinese segments: {count} / {len(chunks)}")
        raise SystemExit(0 if count else 1)
    if data.get("jobId"):
        address = base + "/" + quote(data["jobId"], safe="")
    elif data.get("status") not in {"queued", "processing", "active"}:
        raise SystemExit("Supadata returned no timed transcript")
    time.sleep(5)
raise SystemExit("Transcript job timed out")
