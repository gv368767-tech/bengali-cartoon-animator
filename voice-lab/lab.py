# অফলাইন বাংলা কণ্ঠ-ক্লোনিং সম্ভাব্যতা-পরীক্ষা (শুধু CI-তে): MMS-TTS বাংলা (লেখা→কথা) + kNN-VC (কথার কণ্ঠ বদল)।
import os, sys, time, subprocess, traceback, urllib.request
import numpy as np, torch, scipy.io.wavfile as wf
OUT = "out"; os.makedirs(OUT, exist_ok=True); rep = []
def log(*a):
    s = " ".join(str(x) for x in a); print(s, flush=True); rep.append(s)
urls = [u for u in os.environ.get("REF_URLS", "").split() if u]
TEXT = os.environ.get("TEXT", "আমার মনের একতারা বাজে, পথ হারানো পাখি ঘরে ফিরবে কি")
refs = []
for i, u in enumerate(urls):
    p = f"ref{i}.mp3"; urllib.request.urlretrieve(u, p)
    w = f"ref{i}.wav"; subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", p, "-ar", "16000", "-ac", "1", w], check=True)
    sr, d = wf.read(w); refs.append(w); log(f"ref{i}: {len(d)/sr:.1f}s")
log("মোট রেফারেন্স:", len(refs), "ফাইল")
# ১) বাংলা লেখা → কথা (MMS-TTS)
from transformers import VitsModel, AutoTokenizer
t0 = time.time(); tok = AutoTokenizer.from_pretrained("facebook/mms-tts-ben"); mdl = VitsModel.from_pretrained("facebook/mms-tts-ben").eval()
log("MMS-TTS লোড:", round(time.time() - t0, 1), "s; প্যারামিটার:", sum(p.numel() for p in mdl.parameters()))
inp = tok(TEXT, return_tensors="pt"); log("টোকেন:", inp["input_ids"].shape[-1])
t0 = time.time()
with torch.no_grad(): wav = mdl(**inp).waveform[0].numpy()
sr = mdl.config.sampling_rate; log("MMS বানাতে:", round(time.time() - t0, 1), "s; দৈর্ঘ্য:", round(len(wav) / sr, 1), "s; SR:", sr)
wf.write(f"{OUT}/1_mms_raw.wav", sr, (np.clip(wav, -1, 1) * 32767).astype(np.int16))
# ২) কণ্ঠ বদল (kNN-VC), প্রতিটি রেফারেন্স-সেট আলাদা
if refs:
    try:
        t0 = time.time(); knn = torch.hub.load("bshall/knn-vc", "knn_vc", prematched=True, trust_repo=True, pretrained=True, device="cpu")
        log("kNN-VC লোড:", round(time.time() - t0, 1), "s")
        src = f"{OUT}/1_mms_raw.wav"
        import torchaudio; a, s0 = torchaudio.load(src); a = torchaudio.functional.resample(a, s0, 16000); torchaudio.save("src16.wav", a, 16000)
        t0 = time.time(); q = knn.get_features("src16.wav"); m = knn.get_matching_set(refs)
        for k in (4, 8):
            o = knn.match(q, m, topk=k); torchaudio.save(f"{OUT}/2_converted_topk{k}.wav", o[None], 16000)
        log("কণ্ঠ বদলাতে:", round(time.time() - t0, 1), "s")
    except Exception:
        log("kNN-VC ব্যর্থ:\n" + traceback.format_exc())
open(f"{OUT}/report.txt", "w", encoding="utf8").write("\n".join(rep))
