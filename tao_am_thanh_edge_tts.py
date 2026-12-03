import asyncio
import json
import os
import subprocess
import sys
import edge_tts

VOICE = "vi-VN-HoaiMyNeural"
RATE = "+0%"
CONCURRENCY = 4


def get_audio_duration(file_path):
    try:
        cmd = [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            file_path,
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, check=True)
        return float(result.stdout.strip())
    except Exception:
        return None


async def synthesize_step(idx, total, text, step_file, sem):
    async with sem:
        for attempt in range(1, 5):
            try:
                communicate = edge_tts.Communicate(text, VOICE, rate=RATE)
                await communicate.save(step_file)
                if os.path.exists(step_file) and os.path.getsize(step_file) > 100:
                    print(f"  [OK] Buoc {idx + 1}/{total}")
                    return True
            except Exception as err:
                print(f"  [!] Thu lai buoc {idx + 1}/{total} (lan {attempt}): {err}")
                await asyncio.sleep(0.5 * attempt)
        return False


async def main():
    base_dir = os.path.dirname(os.path.abspath(__file__))
    data_path = os.path.join(base_dir, "data.json")
    audio_dir = os.path.join(base_dir, "audio")
    os.makedirs(audio_dir, exist_ok=True)

    if not os.path.exists(data_path):
        print("Khong tim thay data.json!")
        sys.exit(1)

    with open(data_path, "r", encoding="utf-8") as f:
        lesson = json.load(f)

    steps = []
    for s in lesson.get("drawingSteps", []):
        steps.append(s.get("voiceExplanation") or s.get("caption") or "")
    for s in lesson.get("solutionSteps", []):
        steps.append(s.get("voiceExplanation") or s.get("lineText") or "")

    total = len(steps)
    print(f"Dang tao am thanh song song {CONCURRENCY} luong cho {total} buoc...")

    sem = asyncio.Semaphore(CONCURRENCY)
    step_files = []
    tasks = []
    for idx, text in enumerate(steps):
        step_file = os.path.join(audio_dir, f"step_{idx:02d}.mp3")
        step_files.append(step_file)
        clean_text = text.strip() or "Tiếp theo."
        tasks.append(synthesize_step(idx, total, clean_text, step_file, sem))

    results = await asyncio.gather(*tasks)
    if not all(results):
        print("Co buoc tao am thanh that bai. Vui long kiem tra mang va chay lai!")
        sys.exit(1)

    timeline = []
    current_time = 0.0
    for idx, step_file in enumerate(step_files):
        dur = get_audio_duration(step_file) or 3.0
        timeline.append(
            {
                "stepIndex": idx,
                "start": round(current_time, 3),
                "end": round(current_time + dur, 3),
                "duration": round(dur, 3),
            }
        )
        current_time += dur

    full_audio_path = os.path.join(audio_dir, "full_audio.mp3")
    concat_list_path = os.path.join(audio_dir, "concat_list.txt")
    with open(concat_list_path, "w", encoding="utf-8") as cf:
        for sf in step_files:
            safe_sf = sf.replace("\\", "/")
            cf.write(f"file '{safe_sf}'\n")

    try:
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                concat_list_path,
                "-c",
                "copy",
                full_audio_path,
            ],
            check=True,
            capture_output=True,
        )
    except Exception:
        with open(full_audio_path, "wb") as out_f:
            for sf in step_files:
                with open(sf, "rb") as in_f:
                    out_f.write(in_f.read())

    if os.path.exists(concat_list_path):
        os.remove(concat_list_path)
    for sf in step_files:
        if os.path.exists(sf):
            os.remove(sf)

    lesson["hasStaticAudio"] = True
    lesson["audioTimeline"] = timeline
    with open(data_path, "w", encoding="utf-8") as f:
        json.dump(lesson, f, ensure_ascii=False, indent=2)

    print("Hoan tat! Da tao audio/full_audio.mp3 va cap nhat data.json.")


if __name__ == "__main__":
    asyncio.run(main())
