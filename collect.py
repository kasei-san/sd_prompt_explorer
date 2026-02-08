"""collect.py - Stable Diffusion 画像からプロンプトメタデータを収集する"""

import hashlib
import json
import os
import re
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image

BASE_DIR = Path(r"E:\llm\stable-diffusion-webui-forge\outputs\txt2img-images")
OUTPUT_DIR = Path(__file__).parent / "data"
OUTPUT_FILE = OUTPUT_DIR / "prompts.json"


def normalize_whitespace(text: str) -> str:
    """空白を正規化する（連続空白を1つに、前後トリム）"""
    return re.sub(r"\s+", " ", text).strip()


def strip_weight(text: str) -> str:
    """タグから強度値を除去する。

    例: "(game cg:1.3)" → "(game cg)", "masterpiece:1.2" → "masterpiece"
    """
    return re.sub(r":\s*\d+\.?\d*", "", text)


def split_prompt_tags(text: str) -> list[str]:
    """カンマまたは改行区切りでプロンプトをタグに分割する。

    括弧 () 内のカンマ・改行では分割しない。
    例: "1girl, (masterpiece:1.2), (best quality, high res)"
    → ["1girl", "(masterpiece:1.2)", "(best quality, high res)"]
    """
    tags = []
    current = []
    depth = 0

    for char in text:
        if char == "(":
            depth += 1
            current.append(char)
        elif char == ")":
            depth = max(0, depth - 1)
            current.append(char)
        elif (char == "," or char == "\n") and depth == 0:
            tag = "".join(current).strip()
            if tag:
                tags.append(tag)
            current = []
        else:
            current.append(char)

    tag = "".join(current).strip()
    if tag:
        tags.append(tag)

    return tags


def parse_parameters(params: str) -> tuple[str, str, str]:
    """parameters テキストをポジティブ / ネガティブ / 設定に分割する。

    Returns:
        (positive_prompt, negative_prompt, settings)
    """
    positive = ""
    negative = ""
    settings = ""

    # Negative prompt: で分割
    neg_match = re.search(r"\nNegative prompt:\s*", params)
    # Steps: で始まる行を設定行とみなす
    steps_match = re.search(r"\nSteps:\s*", params)

    if neg_match and steps_match:
        positive = params[: neg_match.start()]
        negative = params[neg_match.end() : steps_match.start()]
        settings = params[steps_match.start() + 1 :]  # 先頭の \n を除去
    elif steps_match:
        positive = params[: steps_match.start()]
        settings = params[steps_match.start() + 1 :]
    elif neg_match:
        positive = params[: neg_match.start()]
        negative = params[neg_match.end() :]
    else:
        positive = params

    return positive.strip(), negative.strip(), settings.strip()


def make_id(normalized_prompt: str) -> str:
    """正規化プロンプトから sha256 先頭8文字の ID を生成する"""
    return hashlib.sha256(normalized_prompt.encode("utf-8")).hexdigest()[:8]


def collect():
    if not BASE_DIR.exists():
        print(f"ERROR: Base directory not found: {BASE_DIR}")
        sys.exit(1)

    # 出力ディレクトリ準備 & 既存データ削除
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    if OUTPUT_FILE.exists():
        OUTPUT_FILE.unlink()
        print(f"Deleted existing {OUTPUT_FILE}")

    # PNG ファイル収集
    png_files = sorted(BASE_DIR.rglob("*.png"))
    total_files = len(png_files)
    print(f"Found {total_files} PNG files in {BASE_DIR}")

    # タグごとにグルーピング
    # key: normalized tag -> { "tag": 生テキスト, "files": [...] }
    groups: dict[str, dict] = {}
    skipped = 0

    for i, png_path in enumerate(png_files, 1):
        if i % 200 == 0 or i == total_files:
            print(f"  Processing {i}/{total_files}...")

        try:
            img = Image.open(png_path)
            params = img.info.get("parameters", "")
            img.close()
        except Exception as e:
            print(f"  WARNING: Failed to read {png_path}: {e}")
            skipped += 1
            continue

        if not params:
            skipped += 1
            continue

        positive, negative, settings = parse_parameters(params)
        if not positive:
            skipped += 1
            continue

        rel_path = png_path.relative_to(BASE_DIR).as_posix()
        mtime = png_path.stat().st_mtime
        tags = split_prompt_tags(positive)

        for tag in tags:
            stripped = strip_weight(tag)
            normalized = normalize_whitespace(stripped)
            if not normalized:
                continue

            if normalized not in groups:
                groups[normalized] = {
                    "tag": stripped.strip(),
                    "files": [],
                }

            groups[normalized]["files"].append({
                "path": rel_path,
                "mtime": mtime,
                "negative_prompt": negative,
                "settings": settings,
                "full_prompt": positive,
            })

    # ヒット数降順ソート → 出力構築
    sorted_tags = sorted(groups.items(), key=lambda x: len(x[1]["files"]), reverse=True)

    prompts_list = []
    for normalized, data in sorted_tags:
        prompts_list.append({
            "id": make_id(normalized),
            "prompt": data["tag"],
            "prompt_normalized": normalized,
            "files": data["files"],
        })

    output = {
        "version": 3,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "base_dir": str(BASE_DIR),
        "total_files": total_files,
        "total_prompts": len(prompts_list),
        "prompts": prompts_list,
    }

    with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
        json.dump(output, f, ensure_ascii=False, indent=2)

    print()
    print(f"=== Collection Complete ===")
    print(f"  Total PNG files: {total_files}")
    print(f"  Skipped (no metadata/prompt): {skipped}")
    print(f"  Unique tags: {len(prompts_list)}")
    print(f"  Output: {OUTPUT_FILE}")
    if prompts_list:
        top = prompts_list[0]
        print(f"  Most used tag ({len(top['files'])} images): {top['prompt']}")


if __name__ == "__main__":
    collect()
