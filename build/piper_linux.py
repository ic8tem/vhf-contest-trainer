#!/usr/bin/env python3
"""Piper per Linux/macOS con gli argomenti che usa build_clips.js (al posto di piper.exe).
Serve: pip install piper-tts==1.3.0   Uso: PIPER=build/piper_linux.py node build/build_clips.js sl_artur
Una riga JSON per clip su stdin: {"text": "...", "output_file": "..."}"""
import argparse
import json
import sys
import wave

from piper import PiperVoice, SynthesisConfig

a = argparse.ArgumentParser()
a.add_argument('-m', required=True)
a.add_argument('--json-input', action='store_true')
a.add_argument('--length_scale', type=float, default=1.0)
a.add_argument('--sentence_silence', type=float, default=0)
a.add_argument('--speaker', type=int)
a.add_argument('-q', action='store_true')
o = a.parse_args()
voice = PiperVoice.load(o.m)
cfg = SynthesisConfig(length_scale=o.length_scale, speaker_id=o.speaker)
for line in sys.stdin:
    if not line.strip():
        continue
    j = json.loads(line)
    with wave.open(j['output_file'], 'wb') as w:
        voice.synthesize_wav(j['text'], w, syn_config=cfg)
