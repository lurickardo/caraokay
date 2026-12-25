"""Roda o UltraSinger com a LETRA REAL no lugar do texto do Whisper.

O Whisper continua rodando, mas só para dar o tempo (quando cada palavra soa). O texto vem da
letra achada (LRCLIB/lyrics.ovh) ou colada. Passos dentro da transcrição do UltraSinger:
  1. Whisper normal (palavras + tempo), guardado em cache para a 2ª rodada não repetir.
  2. Confere letra × o que se ouviu (difflib em palavras sem acento). Abaixo de LYRICS_MIN_MATCH
     no modo `auto`: grava o relatório e sai com código 3 (a pessoa decide na tela).
  3. Cada linha da letra vira um trecho [início, fim] pelas palavras casadas; linha sem casamento
     usa o tempo do LRC deslocado (mediana) ou divide o vão entre as vizinhas.
  4. Alinhamento forçado (whisperx.align, wav2vec2) da letra real nesses trechos.
Hifenização, pitch, BPM e escrita do .txt seguem o pipeline normal do UltraSinger (intocado).

Uso: <venv do UltraSinger>/python server/lyrics_align.py <args do UltraSinger>, cwd = tools/UltraSinger/src.
Env: CARAOKAY_LYRICS (json {source, lines:[{text,t?}]}; ausente = só Whisper), CARAOKAY_REPORT,
CARAOKAY_MODE (auto|force), CARAOKAY_CACHE (pasta de cache por música).
`python3 server/lyrics_align.py --selftest` testa a parte pura sem o UltraSinger.
"""
import difflib
import json
import os
import re
import socket
import statistics
import sys
import unicodedata

# ponytail: limiar empírico (letra certa com Whisper ruim ~0.5–0.8; música errada < 0.3);
# calibrar com músicas reais da festa.
MIN_MATCH = float(os.environ.get("LYRICS_MIN_MATCH", "0.45"))
PAD = 0.25  # folga em volta da linha para o alinhador achar a 1ª e a última sílaba


def norm(word):
    s = unicodedata.normalize("NFD", word.lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[\W_]+", "", s)


def lyric_tokens(lines):
    """[(token, índice da linha)] da letra."""
    out = []
    for li, line in enumerate(lines):
        for w in line["text"].split():
            t = norm(w)
            if t:
                out.append((t, li))
    return out


def match(lyr, asr):
    """Fração da letra que aparece, em ordem, no que o Whisper ouviu + pares letra→ouvido."""
    sm = difflib.SequenceMatcher(None, lyr, asr, autojunk=False)
    pairs = {}
    for a, b, n in sm.get_matching_blocks():
        for k in range(n):
            pairs[a + k] = b + k
    return (len(pairs) / len(lyr) if lyr else 0.0), pairs


def line_windows(lines, toks, pairs, times, total):
    """Trecho [início, fim] em segundos para cada linha da letra (sempre em ordem, sem sobrepor)."""
    n = len(lines)
    by_line = [[] for _ in range(n)]
    for i, (_, li) in enumerate(toks):
        by_line[li].append(i)
    win = [None] * n
    for li, ids in enumerate(by_line):
        js = sorted(pairs[i] for i in ids if i in pairs)
        if not js:
            continue
        med = js[len(js) // 2]
        js = [j for j in js if abs(j - med) <= len(ids) + 3]  # casamento solto longe da linha
        win[li] = [times[js[0]][0] - PAD, times[js[-1]][1] + PAD]
    # Casamento fora de ordem (palavra comum casada em outro refrão) não vira âncora.
    last = -1.0
    for li in range(n):
        if win[li] is None:
            continue
        if win[li][0] + PAD < last:
            win[li] = None
        else:
            last = win[li][0] + PAD
    offs = [win[li][0] + PAD - lines[li]["t"] for li in range(n) if win[li] and "t" in lines[li]]
    off = statistics.median(offs) if offs else None

    li = 0
    while li < n:
        if win[li] is not None:
            li += 1
            continue
        j = li
        while j < n and win[j] is None:
            j += 1
        lo = win[li - 1][1] if li > 0 else 0.0
        hi = win[j][0] if j < n else total
        run = range(li, j)
        if off is not None and all("t" in lines[k] for k in run):
            starts = [min(max(lines[k]["t"] + off, lo), hi) for k in run] + [hi]
        else:
            weights = [max(1, len(by_line[k])) for k in run]
            acc, starts = lo, []
            for w in weights:
                starts.append(acc)
                acc += (hi - lo) * w / sum(weights)
            starts.append(hi)
        for k, idx in enumerate(run):
            win[idx] = [starts[k], starts[k + 1]]
        li = j

    out, prev = [], 0.0
    for li in range(n):
        start = max(0.0, win[li][0], prev)
        end = min(total, max(win[li][1], start + 0.3))
        out.append({"start": start, "end": end, "text": lines[li]["text"]})
        prev = end
    return out


def write_report(report):
    path = os.environ.get("CARAOKAY_REPORT")
    if path:
        with open(path, "w", encoding="utf-8") as f:
            json.dump(report, f, ensure_ascii=False)


def make_transcriber(orig):
    from modules.Speech_Recognition import Whisper as W
    from modules.Speech_Recognition.TranscriptionResult import TranscriptionResult

    def transcribe(audio_path, model, device, align_model, batch, compute, language, keep_numbers):
        cache = os.environ.get("CARAOKAY_CACHE")
        asr_path = os.path.join(cache, f"caraokay-asr-{model.value}.json") if cache else None
        if asr_path and os.path.exists(asr_path):
            print("[caraOkay] reusing cached transcribed data", flush=True)
            with open(asr_path, encoding="utf-8") as f:
                asr = TranscriptionResult.from_json(f.read())
        else:
            asr = orig(audio_path, model, device, align_model, batch, compute, language, keep_numbers)
            if asr_path:
                with open(asr_path, "w", encoding="utf-8") as f:
                    f.write(asr.to_json())
        heard = " ".join(w.word.strip() for w in asr.transcribed_data)[:240]

        lyrics_path = os.environ.get("CARAOKAY_LYRICS")
        if not lyrics_path:
            write_report({"used": False, "heard": heard})
            return asr
        with open(lyrics_path, encoding="utf-8") as f:
            lyrics = json.load(f)
        lines = [l for l in lyrics["lines"] if l["text"].strip()]
        toks = lyric_tokens(lines)
        timed = [w for w in asr.transcribed_data if norm(w.word)]
        ratio, pairs = match([t for t, _ in toks], [norm(w.word) for w in timed])
        print(f"[caraOkay] letra {lyrics['source']} confere {ratio:.0%} com o audio", flush=True)
        report = {"source": lyrics["source"], "ratio": round(ratio, 3), "heard": heard}
        if os.environ.get("CARAOKAY_MODE", "auto") == "auto" and ratio < MIN_MATCH:
            write_report({**report, "review": True})
            sys.exit(3)

        import torch
        import whisperx

        lang = language or asr.detected_language
        audio = whisperx.load_audio(audio_path)
        segments = line_windows(lines, toks, pairs, [(w.start, w.end) for w in timed], len(audio) / 16000)
        if not keep_numbers:
            for s in segments:
                s["text"] = W.number_to_words(s["text"], lang)
        print(f"[caraOkay] Aligning {len(segments)} lyric lines", flush=True)
        torch.load = W._patched_torch_load  # mesmo remendo que o UltraSinger usa ao carregar modelos
        try:
            model_a, meta = whisperx.load_align_model(language_code=lang, device=device, model_name=align_model)
            aligned = whisperx.align(segments, model_a, meta, audio, device, return_char_alignments=False)
        finally:
            torch.load = W._original_torch_load
        words = [w for s in aligned["segments"] for w in s["words"]]
        write_report({**report, "used": True, "unaligned": sum(1 for w in words if "start" not in w)})
        return TranscriptionResult(W.convert_to_transcribed_data(aligned), asr.detected_language)

    return transcribe


def retrying(fn, tries=3):
    """Repete `fn` se a rede falhar (URLError e timeout são OSError); a última falha sobe."""

    def run(*args, **kwargs):
        for left in reversed(range(tries)):
            try:
                return fn(*args, **kwargs)
            except OSError as e:
                if not left:
                    raise
                print(f"[caraOkay] download interrompido ({e}); tentando de novo", flush=True)

    return run


def patch_downloads():
    """Modelos do Demucs e do alinhador vêm por torch.hub, que chama urlopen sem timeout: conexão que
    morre no meio pendurava a geração até o limite de 20 min. 60 s sem receber nada = tenta de novo."""
    import torch.hub

    socket.setdefaulttimeout(float(os.environ.get("CARAOKAY_NET_TIMEOUT", "60")))
    torch.hub.download_url_to_file = retrying(torch.hub.download_url_to_file)


def selftest():
    calls = []

    def flaky():
        calls.append(1)
        if len(calls) < 3:
            raise TimeoutError("parou")
        return "baixou"

    sys.stdout, out = open(os.devnull, "w"), sys.stdout  # o teste espera só "ok" na saída
    try:
        assert retrying(flaky)() == "baixou" and len(calls) == 3
    finally:
        sys.stdout = out
    assert norm("Você,") == "voce" and norm("¡Olé!") == "ole"
    lines = [{"text": "quando eu digo que deixei", "t": 10.0},
             {"text": "de te amar", "t": 14.0},
             {"text": "e porque eu te amo", "t": 20.0}]
    toks = lyric_tokens(lines)
    asr = ["quando", "eu", "digo", "que", "deixa", "de", "te", "amar"]
    times = [(30.0 + i, 30.5 + i) for i in range(len(asr))]
    ratio, pairs = match([t for t, _ in toks], asr)
    assert 0.4 < ratio < 0.6, ratio
    win = line_windows(lines, toks, pairs, times, 100.0)
    assert win[0]["start"] == 30.0 - PAD and win[0]["end"] == 33.5 + PAD, win
    assert win[1]["start"] >= win[0]["end"]
    # 3ª linha sem casamento: LRC 20 s + deslocamento da gravação (≈ +20 s) = ~40 s.
    assert abs(win[2]["start"] - 40.0) < 0.6, win
    assert all(w["end"] > w["start"] for w in win)
    # Música errada: casa quase nada.
    assert match([t for t, _ in toks], ["outra", "coisa", "nada", "a", "ver"])[0] < 0.2
    # Sem LRC: divide o vão pelo tamanho das linhas.
    plain = [{"text": l["text"]} for l in lines]
    win = line_windows(plain, toks, {}, [], 30.0)
    assert win[0]["start"] == 0.0 and win[-1]["end"] == 30.0 and win[0]["end"] < win[1]["end"]
    print("ok")


if __name__ == "__main__":
    if sys.argv[1:] == ["--selftest"]:
        selftest()
        sys.exit(0)
    sys.path.insert(0, os.getcwd())
    patch_downloads()
    import UltraSinger as us

    if os.environ.get("CARAOKAY_CACHE"):
        us.settings.cache_override_path = os.environ["CARAOKAY_CACHE"]
        us.settings.keep_cache = True  # separação/Whisper/pitch ficam para a 2ª rodada
    us.settings.skip_cache_transcription = True  # nossa função decide o cache do Whisper
    us.transcribe_with_whisper = make_transcriber(us.transcribe_with_whisper)
    us.main(sys.argv[1:])
