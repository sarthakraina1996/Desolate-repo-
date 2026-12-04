"""Generates the demo video's voiceover, one WAV per scene, with the Kokoro neural voice.

Usage:
  pip install kokoro-onnx soundfile
  # model files from the Hugging Face repo fastrtc/kokoro-onnx: kokoro-v1.0.onnx, voices-v1.0.bin
  python scripts/make-voiceover.py <model-dir> <out-dir> [narration.json]

Writes <out-dir>/<key>.wav for every line in the narration file (scripts/demo-narration.json by
default; scripts/pitch/narration.json for the pitch video), plus durations.json, which the video
scripts read to time each scene to its narration.
"""

import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

here = Path(__file__).resolve().parent
model_dir = Path(sys.argv[1])
out_dir = Path(sys.argv[2])
out_dir.mkdir(parents=True, exist_ok=True)

script_path = Path(sys.argv[3]) if len(sys.argv) > 3 else here / "demo-narration.json"
script = json.loads(script_path.read_text(encoding="utf-8"))
kokoro = Kokoro(str(model_dir / "kokoro-v1.0.onnx"), str(model_dir / "voices-v1.0.bin"))

durations = {}
for key, text in script["lines"].items():
    samples, rate = kokoro.create(
        text, voice=script["voice"], speed=script.get("speed", 1.0), lang=script.get("lang", "en-gb")
    )
    # A short fade in and out so clips never click.
    fade = int(rate * 0.012)
    envelope = np.ones(len(samples), dtype=np.float32)
    envelope[:fade] = np.linspace(0, 1, fade)
    envelope[-fade:] = np.linspace(1, 0, fade)
    sf.write(out_dir / f"{key}.wav", (samples * envelope).astype(np.float32), rate)
    durations[key] = round(len(samples) / rate, 3)
    print(f"{key}: {durations[key]:.1f}s")

(out_dir / "durations.json").write_text(json.dumps(durations, indent=2))
print(f"Total narration: {sum(durations.values()):.1f}s")
