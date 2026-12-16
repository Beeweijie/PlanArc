"""One-off English recognition. Only text and timing leave this process."""
import json
from pathlib import Path
import sys


def speakers(home, audio, turns, speaker_count):
    import numpy as np
    import sherpa_onnx
    config = sherpa_onnx.SpeakerEmbeddingExtractorConfig(model=str(home/"speakers.onnx"), num_threads=2)
    extractor = sherpa_onnx.SpeakerEmbeddingExtractor(config)
    vectors, indices = [], []
    for i, turn in enumerate(turns):
        clip = audio[int(turn["start"]*16000):int(turn["end"]*16000)]
        if len(clip)<9600:
            continue
        stream = extractor.create_stream()
        stream.accept_waveform(16000,clip)
        stream.input_finished()
        if not extractor.is_ready(stream):
            continue
        v = np.array(extractor.compute(stream))
        vectors.append(v / max(1e-9,np.linalg.norm(v)))
        indices.append(i)
    if not indices:
        return
    x = np.stack(vectors)
    labels = cluster(x, speaker_count)
    letters = {}
    for i,label in zip(indices,labels):
        turns[i]["speaker"] = letters.setdefault(label, chr(65+len(letters)))


def cluster(x, limit):
    """Seed distinct voices by cosine distance. A head count is an upper bound."""
    import numpy as np
    seeds = [int(np.argmin(x @ x.mean(axis=0)))]
    while len(seeds) < min(limit, len(x)):
        nearest = (x @ x[seeds].T).max(axis=1)
        far = int(np.argmin(nearest))
        if nearest[far] > .65 or far in seeds:
            break
        seeds.append(far)
    centres = x[seeds]
    for _ in range(10):
        labels = (x @ centres.T).argmax(axis=1)
        centres = np.stack([x[labels==k].mean(axis=0) for k in np.unique(labels)])
        centres /= np.maximum(1e-9,np.linalg.norm(centres,axis=1,keepdims=True))
    return (x @ centres.T).argmax(axis=1)


def repair_silent_leads(audio, turns):
    """Whisper can place the first word of a sentence inside a VAD gap."""
    for i in range(len(turns)-2, 0, -1):
        prev, lead, following = turns[i-1:i+2]
        if (not prev["text"].endswith((".", "?", "!")) or len(lead["text"].split()) != 1
                or lead["text"].endswith((".", "?", "!")) or lead["start"]-prev["end"] > .1
                or not .55 <= following["start"]-lead["end"] <= 1.5):
            continue
        # Only move a word if its timestamp covers silence after the previous
        # speaker's tail, and speech actually resumes near the next word.
        # A compressed recording can retain the tail of the previous word
        # for several frames. Require at least half a second of quiet after it.
        a = int((lead["start"]+.4)*16000)
        b = int(lead["end"]*16000)
        c = int(following["start"]*16000)
        if b-a < 8000 or c > len(audio) or max(map(abs, audio[a:b])) > .002:
            continue
        onset = next((j for j in range(b,c,320) if max(map(abs, audio[j:j+320])) > .015), None)
        if onset is None or c-onset > 9600:
            continue
        following["start"] = round(max(b,onset-1280)/16000,2)
        following["text"] = lead["text"] + " " + following["text"]
        turns.pop(i)


def main(home, path, speaker_count):
    sys.path.insert(0,str(home/"asr-python"))
    from faster_whisper import WhisperModel
    from faster_whisper.audio import decode_audio
    model = WhisperModel(str(home/"whisper-base.en"),device="cpu",compute_type="int8",cpu_threads=4,local_files_only=True)
    with path.open("rb") as stream:
        audio = decode_audio(stream)
    segments,_ = model.transcribe(audio,language="en",beam_size=3,word_timestamps=True,
                                  vad_filter=True, vad_parameters={"min_silence_duration_ms":400})
    turns = []
    for segment in segments:
        for word in segment.words or []:
            if not word.word.strip():
                continue
            if (not turns or word.start-turns[-1]["end"]>=.55 or
                    (word.start-turns[-1]["start"]>1 and turns[-1]["text"].endswith((".","!","?"))) or
                    word.end-turns[-1]["start"]>22):
                turns.append(dict(start=round(word.start,2),speaker="?",text="",end=0))
            turns[-1]["text"] += word.word
            turns[-1]["end"] = round(word.end,2)
    for turn in turns:
        turn["text"] = turn["text"].strip()
    repair_silent_leads(audio, turns)
    if speaker_count == 1:
        for turn in turns:
            turn["speaker"] = "A"
    elif (home/"speakers.onnx").exists():
        try:
            speakers(home,audio,turns,speaker_count)
        except (ImportError,RuntimeError,ValueError):
            # Keep useful speech when the optional voice clustering model is unavailable.
            pass
    print(json.dumps(turns,ensure_ascii=True))


if __name__ == "__main__":
    main(Path(sys.argv[1]),Path(sys.argv[2]),int(sys.argv[3]) if len(sys.argv)>3 else 2)
