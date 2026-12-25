"""يولّد ملفات صوت الراوي وقت البناء: python3 scripts/make_voices.py [--force]
المتطلبات: pip install edge-tts   و ffmpeg (اختياري، لتوحيد مستوى الصوت)."""
import asyncio, json, os, shutil, subprocess, sys
from pathlib import Path

import certifi

# بعض البيئات فيها شهادة شركة خاصة؛ edge-tts يقرأ من certifi بس
if os.environ.get("SSL_CERT_FILE"):
    certifi.where = lambda: os.environ["SSL_CERT_FILE"]
import edge_tts  # noqa: E402

VOICE, RATE, PITCH = "ar-KW-FahedNeural", "-10%", "-5Hz"
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web/public/voice"
LINES = json.loads((ROOT / "shared/voice-lines.json").read_text("utf-8"))


async def make(theme: str, key: str, text: str, gate: asyncio.Semaphore) -> None:
    dst = OUT / theme / f"{key}.mp3"
    if dst.exists() and "--force" not in sys.argv:
        return
    dst.parent.mkdir(parents=True, exist_ok=True)
    raw = dst.with_suffix(".raw.mp3")
    async with gate:
        for attempt in range(4):
            try:
                await edge_tts.Communicate(text, VOICE, rate=RATE, pitch=PITCH).save(str(raw))
                break
            except Exception:
                if attempt == 3:
                    raise
                await asyncio.sleep(2 ** attempt)
    if shutil.which("ffmpeg"):
        # نقص السكوت من البداية والنهاية ونوحّد الصوت
        trim = "silenceremove=start_periods=1:start_threshold=-50dB"
        af = f"{trim},areverse,{trim},areverse,loudnorm=I=-16:TP=-1.5,apad=pad_dur=0.15"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-af", af,
                        "-ar", "24000", "-ac", "1", "-b:a", "48k", dst], check=True)
        raw.unlink()
    else:
        raw.rename(dst)
    print(f"{theme}/{key}")


async def main() -> None:
    gate = asyncio.Semaphore(4)
    await asyncio.gather(*(make(t, k, v, gate) for t, d in LINES.items() for k, v in d.items()))


asyncio.run(main())
