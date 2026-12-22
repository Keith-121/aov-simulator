#!/usr/bin/env python3
"""
Fetch official Arena of Valor (Taiwan) hero data and images from moba.garena.tw.
Uses only Python 3 standard library.
Outputs:
  - data/heroes.json
  - data/heroes.js (window.AOV_DATA = {...}; for file:// compatibility)
  - assets/heroes/<id>/{avatar,splash,skill_0,...}.<ext>
"""

import html as html_lib
import json
import os
import re
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
ASSETS_DIR = ROOT / "assets" / "heroes"

BASE_URL = "https://moba.garena.tw"
HERO_LIST_URL = f"{BASE_URL}/game/heroes/"

TAG_MAP = {
    "tank": "坦克",
    "soldier": "戰士",
    "assassin": "刺客",
    "master": "法師",
    "archer": "射手",
    "aid": "輔助",
}

STAT_KEY_MAP = {
    "生存能力": "survival",
    "攻擊傷害": "attack",
    "技能效果": "skill",
    "上手難度": "difficulty",
}

USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
)


def make_ssl_context() -> ssl.SSLContext:
    cafile = "/etc/ssl/cert.pem"
    if os.path.exists(cafile):
        return ssl.create_default_context(cafile=cafile)
    return ssl.create_default_context()


SSL_CTX = make_ssl_context()


def normalize_url(url: str) -> str:
    url = url.strip()
    if not url:
        return ""
    if url.startswith("//"):
        return "https:" + url
    if url.startswith("/"):
        return BASE_URL + url
    return url


def fetch_bytes(url: str, retries: int = 3, timeout: int = 20) -> bytes:
    last_err = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": USER_AGENT,
                    "Referer": BASE_URL + "/",
                    "Accept": "*/*",
                },
            )
            with urllib.request.urlopen(req, context=SSL_CTX, timeout=timeout) as resp:
                return resp.read()
        except Exception as e:
            last_err = e
            if attempt < retries - 1:
                time.sleep(0.8 * (attempt + 1))
    raise RuntimeError(f"Failed to fetch {url}: {last_err}")


def fetch_text(url: str, retries: int = 3, timeout: int = 20) -> str:
    raw = fetch_bytes(url, retries=retries, timeout=timeout)
    return raw.decode("utf-8", errors="replace")


def guess_ext(url: str, default: str = ".jpg") -> str:
    parsed = urllib.parse.urlparse(url)
    ext = os.path.splitext(parsed.path)[1].lower()
    if ext in (".jpg", ".jpeg", ".png", ".webp", ".gif", ".mp3", ".ogg", ".wav"):
        return ".jpg" if ext == ".jpeg" else ext
    return default


def download_file(url: str, dest_base: Path, default_ext: str = ".jpg") -> str | None:
    if not url:
        return None
    ext = guess_ext(url, default_ext)
    dest = dest_base.with_suffix(ext)
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 500:
        return str(dest.relative_to(ROOT)).replace("\\", "/")
    try:
        data = fetch_bytes(url, retries=3, timeout=25)
        if len(data) <= 500:
            return None
        dest.write_bytes(data)
        return str(dest.relative_to(ROOT)).replace("\\", "/")
    except Exception as e:
        print(f"  [WARN] Download failed for {url}: {e}", flush=True)
        return None


def clean_text(raw: str) -> str:
    text = html_lib.unescape(raw)
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t\u00a0]+", " ", text)
    text = re.sub(r"\n\s*\n+", "\n", text)
    return text.strip()


def clean_skill_desc(raw: str) -> str:
    # Keep <color=#HEX>...</color> tags, strip other accidental HTML tags like <br>, <p>
    text = raw.replace("<br>", "\n").replace("<br/>", "\n").replace("<br />", "\n")
    # Protect color tags
    color_open = []
    def save_open(m):
        idx = len(color_open)
        color_open.append(f"<color=#{m.group(1)}>")
        return f"__COPEN_{idx}__"

    text = re.sub(r"<color\s*=\s*#([0-9a-fA-F]{3,8})\s*>", save_open, text, flags=re.I)
    text = re.sub(r"</color\s*>", "__CCLOSE__", text, flags=re.I)
    # Remove any remaining HTML tags
    text = re.sub(r"<[^>]+>", "", text)
    text = html_lib.unescape(text)
    # Restore color tags
    for idx, tag in enumerate(color_open):
        text = text.replace(f"__COPEN_{idx}__", tag)
    text = text.replace("__CCLOSE__", "</color>")
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    lines = [re.sub(r"[ \t\u00a0]+", " ", line).strip() for line in text.split("\n")]
    lines = [line for line in lines if line]
    return "\n".join(lines).strip()


def parse_hero_list(page_html: str) -> list[dict]:
    heroes = []
    seen = set()
    pattern = re.compile(
        r'<li[^>]*class="[^"]*herolist[^"]*"[^>]*data-tags="([^"]*)"[^>]*>(.*?)</li>',
        re.S | re.I,
    )
    for m in pattern.finditer(page_html):
        primary_tag = m.group(1).strip()
        block = m.group(2)
        id_m = re.search(r'href="/game/hero/(\d+)"', block)
        if not id_m:
            continue
        hid = int(id_m.group(1))
        if hid in seen:
            continue
        seen.add(hid)
        name_m = re.search(r'class="h_l_name"[^>]*>(.*?)</div>', block, re.S)
        name = clean_text(name_m.group(1)) if name_m else f"英雄 {hid}"
        bg_m = re.search(r"background\s*:\s*url\(([^)]+)\)", block, re.I)
        avatar_url = normalize_url(bg_m.group(1).strip("'\" ")) if bg_m else ""
        heroes.append(
            {
                "id": hid,
                "primaryTag": primary_tag,
                "listName": name,
                "avatarUrl": avatar_url,
                "detailUrl": f"{BASE_URL}/game/hero/{hid}",
            }
        )
    heroes.sort(key=lambda h: h["id"])
    return heroes


def find_real_audio_url(page_html: str) -> str | None:
    # Look for explicit mp3/ogg/wav asset URLs, ignoring video-js boilerplate or empty templates
    candidates = re.findall(
        r'(?:src|href|data-src)\s*=\s*["\']([^"\']+\.(?:mp3|ogg|wav)(?:\?[^"\']*)?)["\']',
        page_html,
        flags=re.I,
    )
    for url in candidates:
        low = url.lower()
        if "video-js" in low or "static/web/" in low:
            continue
        return normalize_url(url)
    # Also inspect <audio> tags
    audio_tags = re.findall(r"<audio[^>]*>(.*?)</audio>", page_html, flags=re.S | re.I)
    for tag_body in audio_tags:
        m = re.search(r'src=["\']([^"\']+)["\']', tag_body, flags=re.I)
        if m:
            return normalize_url(m.group(1))
    return None


def parse_and_download_hero(item: dict) -> dict:
    hid = item["id"]
    hero_dir = ASSETS_DIR / str(hid)
    hero_dir.mkdir(parents=True, exist_ok=True)

    page_html = fetch_text(item["detailUrl"], retries=3, timeout=20)

    # Name
    name_m = re.search(r'class="h_i_t_name"[^>]*>(.*?)</div>', page_html, re.S)
    name = clean_text(name_m.group(1)) if name_m else item["listName"]
    if not name:
        name = item["listName"]

    # Roles
    raw_roles = re.findall(r'class="h_i_t_icon"[^>]*>(.*?)</div>', page_html, re.S)
    roles = []
    for r in raw_roles:
        r_clean = clean_text(r)
        if r_clean and r_clean not in roles:
            roles.append(r_clean)
    if not roles and item["primaryTag"] in TAG_MAP:
        roles = [TAG_MAP[item["primaryTag"]]]

    # Splash banner (first image)
    banners = re.findall(
        r'class="hero_banner-list__item-img"[^>]*src="([^"]+)"', page_html, re.I
    )
    splash_url = normalize_url(banners[0]) if banners else item["avatarUrl"]

    # Fallback avatar from detail page if list page lacked one
    avatar_url = item["avatarUrl"]
    if not avatar_url:
        pic_m = re.search(r'class="h_i_pic"[^>]*>\s*<img[^>]*src="([^"]+)"', page_html, re.S | re.I)
        if pic_m:
            avatar_url = normalize_url(pic_m.group(1))

    # Stats
    stats = {"survival": 0.0, "attack": 0.0, "skill": 0.0, "difficulty": 0.0}
    stat_matches = re.findall(
        r'class="hero-data__overview-item-dt"[^>]*>(.*?)</dt>.*?class="hero-data__overview-item-val"[^>]*>(.*?)</dd>',
        page_html,
        re.S,
    )
    for label, val in stat_matches:
        key = STAT_KEY_MAP.get(clean_text(label))
        if key:
            try:
                stats[key] = round(float(clean_text(val)), 1)
            except ValueError:
                pass

    # Skills (extract all <div class="event"> blocks dynamically)
    skills = []
    event_blocks = re.findall(
        r'<div class="event">(.*?)</div>\s*(?=<div class="event">|</div>\s*</div>\s*<script|</div>\s*</div>\s*$)',
        page_html,
        re.S,
    )
    # Simpler reliable extraction: split from skill section heading
    skill_section_m = re.search(r'<div id="title">\s*<h1>技能介紹</h1>\s*</div>(.*?)<script', page_html, re.S)
    skill_area = skill_section_m.group(1) if skill_section_m else page_html
    raw_skills = re.findall(
        r'<div class="h_skill">\s*<img[^>]*src="([^"]*)"[^>]*>.*?<div class="h_c_title">(.*?)</div>\s*<div class="h_c_text">(.*?)</div>',
        skill_area,
        re.S | re.I,
    )

    for idx, (icon_url_raw, skill_name_raw, skill_desc_raw) in enumerate(raw_skills):
        icon_url = normalize_url(icon_url_raw)
        skill_name = clean_text(skill_name_raw)
        skill_desc = clean_skill_desc(skill_desc_raw)
        local_icon = download_file(icon_url, hero_dir / f"skill_{idx}", default_ext=".png")
        skills.append(
            {
                "name": skill_name,
                "icon": local_icon,
                "description": skill_desc,
            }
        )

    # Download avatar & splash
    local_avatar = download_file(avatar_url, hero_dir / "avatar", default_ext=".jpg")
    local_splash = download_file(splash_url, hero_dir / "splash", default_ext=".jpg")
    if not local_splash and local_avatar:
        local_splash = local_avatar
    if not local_avatar and local_splash:
        local_avatar = local_splash

    # Check audio
    audio_url = find_real_audio_url(page_html)
    local_audio = None
    if audio_url:
        local_audio = download_file(audio_url, hero_dir / "voice", default_ext=".mp3")

    return {
        "id": hid,
        "name": name,
        "primaryTag": item["primaryTag"],
        "roles": roles,
        "avatar": local_avatar,
        "splash": local_splash,
        "stats": stats,
        "skills": skills,
        "audio": local_audio,
        "officialUrl": item["detailUrl"],
    }


def main() -> int:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)

    print(f"Fetching hero list from {HERO_LIST_URL} ...", flush=True)
    list_html = fetch_text(HERO_LIST_URL)
    items = parse_hero_list(list_html)
    print(f"Found {len(items)} heroes on official site.", flush=True)
    if not items:
        print("[ERROR] No heroes parsed from list page.", file=sys.stderr)
        return 1

    results = []
    errors = []
    total = len(items)
    done = 0

    with ThreadPoolExecutor(max_workers=8) as pool:
        future_map = {pool.submit(parse_and_download_hero, item): item for item in items}
        for fut in as_completed(future_map):
            item = future_map[fut]
            done += 1
            try:
                hero = fut.result()
                results.append(hero)
                print(
                    f"  [{done:3d}/{total}] #{hero['id']:3d} {hero['name']} "
                    f"({','.join(hero['roles'])}) skills={len(hero['skills'])} "
                    f"img={'OK' if hero['avatar'] and hero['splash'] else 'MISS'} "
                    f"audio={'YES' if hero['audio'] else 'NO'}",
                    flush=True,
                )
            except Exception as e:
                errors.append((item["id"], item["listName"], str(e)))
                print(f"  [{done:3d}/{total}] [FAIL] #{item['id']} {item['listName']}: {e}", flush=True)

    results.sort(key=lambda h: h["id"])
    audio_count = sum(1 for h in results if h.get("audio"))
    missing_img = [h["id"] for h in results if not h.get("avatar") or not h.get("splash")]

    payload = {
        "fetchedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": HERO_LIST_URL,
        "total": len(results),
        "audioCount": audio_count,
        "heroes": results,
    }

    json_path = DATA_DIR / "heroes.json"
    js_path = DATA_DIR / "heroes.js"
    json_text = json.dumps(payload, ensure_ascii=False, indent=2)
    json_path.write_text(json_text, encoding="utf-8")
    js_path.write_text(f"window.AOV_DATA = {json_text};\n", encoding="utf-8")

    print("\n=== SUMMARY ===", flush=True)
    print(f"Total fetched : {len(results)} / {total}", flush=True)
    print(f"Errors        : {len(errors)}", flush=True)
    print(f"Missing imgs  : {len(missing_img)} {missing_img[:10]}", flush=True)
    print(f"Audio found   : {audio_count}", flush=True)
    print(f"Saved JSON    : {json_path}", flush=True)
    print(f"Saved JS      : {js_path}", flush=True)

    if errors:
        print("\nFailed heroes:", errors, file=sys.stderr)
    return 0 if len(errors) == 0 else 2


if __name__ == "__main__":
    raise SystemExit(main())
