"""app.py - SD Prompt Explorer Web アプリケーション"""

import json
import socket
import webbrowser
from pathlib import Path

from flask import Flask, abort, jsonify, request, send_file, send_from_directory

app = Flask(__name__, static_folder="static", static_url_path="/static")

DATA_FILE = Path(__file__).parent / "data" / "prompts.json"

# 起動時にデータをロード
_data = None


def get_data():
    global _data
    if _data is None:
        if not DATA_FILE.exists():
            _data = {"prompts": [], "total_files": 0, "total_prompts": 0}
        else:
            with open(DATA_FILE, "r", encoding="utf-8") as f:
                _data = json.load(f)
    return _data


@app.route("/")
def index():
    return send_from_directory("static", "index.html")


@app.route("/api/prompts")
def api_prompts():
    data = get_data()
    q = request.args.get("q", "").strip().lower()

    prompts = data["prompts"]
    if q:
        prompts = [
            p for p in prompts
            if q in p["prompt_normalized"].lower()
        ]

    # ファイル内容は一覧では不要なので軽量化
    result = []
    for p in prompts:
        result.append({
            "id": p["id"],
            "prompt": p["prompt"],
            "count": len(p["files"]),
        })

    return jsonify({
        "total_files": data["total_files"],
        "total_prompts": data["total_prompts"],
        "filtered_count": len(result),
        "prompts": result,
    })


@app.route("/api/prompt/<prompt_id>")
def api_prompt_detail(prompt_id):
    """個別プロンプトの詳細（files 含む）"""
    data = get_data()
    for p in data["prompts"]:
        if p["id"] == prompt_id:
            return jsonify(p)
    abort(404)


@app.route("/api/image/<path:image_path>")
def api_image(image_path):
    data = get_data()
    base_dir = Path(data.get("base_dir", ""))

    # パストラバーサル防御
    if ".." in image_path:
        abort(403)

    full_path = base_dir / image_path

    # base_dir 配下にいることを確認
    try:
        full_path.resolve().relative_to(base_dir.resolve())
    except ValueError:
        abort(403)

    if not full_path.exists():
        abort(404)

    return send_file(full_path, mimetype="image/png")


def find_available_port(start_port, max_attempts=10):
    """start_port から順に空きポートを探す。"""
    for i in range(max_attempts):
        port = start_port + i
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    return None


if __name__ == "__main__":
    print("Loading data...")
    get_data()
    data = get_data()
    print(f"  {data['total_prompts']} tags, {data['total_files']} files")

    DEFAULT_PORT = 4643
    port = find_available_port(DEFAULT_PORT)
    if port is None:
        print(f"Error: ports {DEFAULT_PORT}-{DEFAULT_PORT + 9} are all in use.")
        exit(1)
    if port != DEFAULT_PORT:
        print(f"Port {DEFAULT_PORT} is in use, using port {port} instead.")

    url = f"http://localhost:{port}"
    print(f"Starting server at {url}")
    webbrowser.open(url)
    app.run(host="127.0.0.1", port=port, debug=False)
