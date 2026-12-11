#!/usr/bin/env python3
"""
Sistema de Sorteio — Parceria WincashBR + 2M
Servidor HTTP + API REST com persistência em SQLite.

Usa apenas a biblioteca padrão do Python (3.9+). Execute:
    python server.py            -> http://127.0.0.1:8080
    python server.py --port 9000 --host 0.0.0.0 --no-browser
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import hmac
import io
import json
import mimetypes
import os
import re
import secrets
import sqlite3
import sys
import threading
import time
import uuid
import webbrowser
import zipfile
from datetime import datetime, timedelta
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import urllib.request
from urllib.parse import parse_qs, unquote, urlparse
from xml.sax.saxutils import escape as xml_escape

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
UPLOAD_DIR = DATA_DIR / "uploads"
DB_PATH = DATA_DIR / "sorteio.db"

SESSION_COOKIE = "sorteio_sid"
SESSION_HOURS = 12
MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_JSON_BYTES = 256 * 1024

# Lista inicial de participantes — mantida EXATAMENTE como fornecida.
# Cada linha é uma inscrição individual (duplicados são intencionais).
INITIAL_PARTICIPANTS = [
    "Abner Magalhaes", "Aleison", "Allan Wilian", "Aloisio",
    "Ana Beatriz", "Anderson da Silva", "André Luis mitterhofer", "Andrileia do Carmo",
    "Bruno Marciano", "Carlos Eduardo", "Carlos José", "Davi Rodrigues",
    "Devanir Henrique", "Edilson da Costa", "Edmar Oliveira", "Elidiana",
    "Eliete Guandes", "Eutarcilio Costa", "Flavio Jose", "Fransisco de Assis",
    "Gabriel de Oliveira", "Gilberto Rodrigo", "Glaucio de Souza", "GUSTAVO",
    "Gustavo Vieira", "Iran dos Santos", "Jheron Jesus", "Joao Lucas",
    "José Fernando", "Jose Raimundo", "Jose Saturnino", "LUCAS BARBOSA",
    "Lucas Lopes", "Luciano Lopes", "Luis Claudio", "Maiky Sander", "Marcos Ely",
    "Marilia treice", "Maylon Goncalves", "Michel", "Neimar José",
    "Nicolas De Souza", "Nilson", "Orlando", "Paulo", "Paulo Roberto",
    "Rafael", "Rafael", "Raimundo Albano", "Reginaldo De Oliveira",
    "Renata Adriana", "Renata Adriana", "Sebastiao de Almeida", "TIAGO",
    "Victor Hugo", "Victor Rossi",
]

# Vínculo de cada inscrição ao seu posto (estabelecimento).
# Os nomes aqui seguem a grafia JÁ CADASTRADA (preservada). Nomes repetidos
# (Rafael, Renata Adriana) são vinculados por ordem de id: o 1º ao 1º posto citado.
# Total: 56 vínculos em 6 postos.
POSTO_ASSIGNMENTS = {
    "Posto Andradas": ["Aleison", "Aloisio", "Elidiana", "Eliete Guandes", "Gustavo Vieira",
                       "LUCAS BARBOSA", "Luis Claudio", "Orlando", "Rafael", "Renata Adriana", "Victor Rossi"],
    "Posto Chaminé": ["Carlos José", "Fransisco de Assis", "Gabriel de Oliveira", "Iran dos Santos",
                      "José Fernando", "Neimar José", "Paulo Roberto", "Rafael", "Raimundo Albano"],
    "Posto Mergulhão": ["Abner Magalhaes", "Ana Beatriz", "André Luis mitterhofer", "Bruno Marciano",
                        "Edmar Oliveira", "Gilberto Rodrigo", "Jose Raimundo", "Maylon Goncalves", "Renata Adriana"],
    "Posto Salvaterra": ["Andrileia do Carmo", "Carlos Eduardo", "Flavio Jose", "GUSTAVO",
                         "Jheron Jesus", "Jose Saturnino", "Luciano Lopes", "Marcos Ely", "Nilson",
                         "Sebastiao de Almeida", "TIAGO"],
    "Posto São João": ["Anderson da Silva", "Davi Rodrigues", "Eutarcilio Costa", "Glaucio de Souza",
                       "Lucas Lopes", "Maiky Sander", "Marilia treice", "Victor Hugo"],
    "Posto Moreira": ["Allan Wilian", "Devanir Henrique", "Edilson da Costa", "Joao Lucas", "Michel",
                      "Nicolas De Souza", "Paulo", "Reginaldo De Oliveira"],
}

# Funcionários desligados: removidos do cadastro uma única vez (nome, posto).
# Os nomes repetidos em outros postos (ex.: "Michel" do Posto Moreira) são mantidos.
REMOVED_PARTICIPANTS = [
    ("Michel Furtado", "Posto São João"),
    ("Aloisio Simao", "Posto Salvaterra"),
    ("Orlando Lima", "Posto Salvaterra"),
    ("REGINALDO", "Posto Salvaterra"),
    ("Vinicius Pereira", "Posto Moreira"),
]

# Prêmio cadastrado automaticamente uma única vez (pode ser editado ou excluído no painel).
DEFAULT_PRIZE = {
    "name": "Kit WincashBR",
    "description": "Sacola WincashBR, copo térmico, kit churrasco (faca, garfo e pegador), "
                   "mouse pad AC Tecnologias e 2 canetas.",
    "image": "/assets/premios/kit-wincashbr.webp",
    "quantity": 1,
}

DEFAULT_SETTINGS = {
    "event_title": "SORTEIO ESPECIAL",
    "event_subtitle": "Uma parceria de sucesso merece grandes prêmios!",
    "winner_title": "TEMOS UM GANHADOR!",
    "winner_message": "Parabéns! Você foi o grande contemplado!",
    "sound_enabled": True,
    "sound_volume": 0.7,
    "animation_duration": 10,
    "suspense_pause": 2.0,
    "show_countdown": True,
    "allow_multiple_wins": True,
    "fullscreen_on_draw": True,
    "logo_wincash": "/assets/logos/logo-wincashbr-light.png",
    "logo_2m": "/assets/logos/logo-2m-light.png",
}

# Validação das configurações: (tipo, mínimo, máximo)
SETTINGS_SCHEMA = {
    "event_title": ("str", 1, 60),
    "event_subtitle": ("str", 0, 160),
    "winner_title": ("str", 1, 60),
    "winner_message": ("str", 0, 200),
    "sound_enabled": ("bool",),
    "sound_volume": ("float", 0.0, 1.0),
    "animation_duration": ("int", 4, 40),
    "suspense_pause": ("float", 0.5, 6.0),
    "show_countdown": ("bool",),
    "allow_multiple_wins": ("bool",),
    "fullscreen_on_draw": ("bool",),
    "logo_wincash": ("image",),
    "logo_2m": ("image",),
}

DB_LOCK = threading.RLock()
LOGIN_ATTEMPTS: dict[str, list[float]] = {}


class ApiError(Exception):
    def __init__(self, status: int, message: str, code: str = "error", extra: dict | None = None):
        super().__init__(message)
        self.status = status
        self.message = message
        self.code = code
        self.extra = extra or {}


# --------------------------------------------------------------------------- #
# Banco de dados
# --------------------------------------------------------------------------- #
def now_iso() -> str:
    return datetime.now().astimezone().isoformat(timespec="seconds")


def connect() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db() -> None:
    DATA_DIR.mkdir(exist_ok=True)
    UPLOAD_DIR.mkdir(exist_ok=True)
    with DB_LOCK, connect() as conn:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
            CREATE TABLE IF NOT EXISTS participants (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS prizes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                image TEXT NOT NULL DEFAULT '',
                quantity INTEGER NOT NULL DEFAULT 1,
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS draws (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                number INTEGER NOT NULL UNIQUE,
                participant_id INTEGER,
                participant_name TEXT NOT NULL,
                prize_id INTEGER,
                prize_name TEXT NOT NULL,
                prize_image TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL CHECK (status IN ('pendente','confirmado','anulado')),
                pool_size INTEGER NOT NULL,
                pool_ids TEXT NOT NULL,
                random_index INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                confirmed_at TEXT,
                annulled_at TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_draws_status ON draws(status);
            CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                expires_at REAL NOT NULL
            );
            """
        )
        seeded = conn.execute("SELECT value FROM meta WHERE key='participants_seeded'").fetchone()
        if not seeded:
            ts = now_iso()
            conn.executemany(
                "INSERT INTO participants (name, active, created_at, updated_at) VALUES (?, 1, ?, ?)",
                [(n, ts, ts) for n in INITIAL_PARTICIPANTS],
            )
            conn.execute("INSERT INTO meta (key, value) VALUES ('participants_seeded', ?)", (ts,))
        for key, value in DEFAULT_SETTINGS.items():
            conn.execute(
                "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)", (key, json.dumps(value))
            )
        migrate_postos(conn)
        migrate_removed_participants(conn)
        seed_default_prize(conn)
        conn.execute("DELETE FROM sessions WHERE expires_at < ?", (time.time(),))


def columns(conn, table) -> set[str]:
    return {r["name"] for r in conn.execute(f"PRAGMA table_info({table})")}


def migrate_postos(conn) -> None:
    """Cria a estrutura de postos e vincula os cadastros existentes (executa uma única vez).
    Preserva nomes, ids, prêmios e histórico já registrados."""
    conn.execute(
        """CREATE TABLE IF NOT EXISTS postos (
               id INTEGER PRIMARY KEY AUTOINCREMENT,
               name TEXT NOT NULL UNIQUE COLLATE NOCASE,
               sort_order INTEGER NOT NULL DEFAULT 0,
               created_at TEXT NOT NULL)"""
    )
    if "posto_id" not in columns(conn, "participants"):
        conn.execute("ALTER TABLE participants ADD COLUMN posto_id INTEGER REFERENCES postos(id)")
    if "participant_posto" not in columns(conn, "draws"):
        conn.execute("ALTER TABLE draws ADD COLUMN participant_posto TEXT NOT NULL DEFAULT ''")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_participants_posto ON participants(posto_id)")

    if meta_get(conn, "postos_seeded"):
        return
    ts = now_iso()
    unmatched = []
    for order, (posto, names) in enumerate(POSTO_ASSIGNMENTS.items(), start=1):
        conn.execute("INSERT OR IGNORE INTO postos (name, sort_order, created_at) VALUES (?,?,?)", (posto, order, ts))
        pid = conn.execute("SELECT id FROM postos WHERE name=?", (posto,)).fetchone()["id"]
        for name in names:
            row = conn.execute(
                "SELECT id FROM participants WHERE name=? AND posto_id IS NULL ORDER BY id LIMIT 1", (name,)
            ).fetchone()
            if row:
                conn.execute("UPDATE participants SET posto_id=? WHERE id=?", (pid, row["id"]))
            else:
                unmatched.append(f"{posto}: {name}")
    # Histórico: registra o posto dos ganhadores já sorteados
    conn.execute(
        """UPDATE draws SET participant_posto = COALESCE((
               SELECT po.name FROM participants pa JOIN postos po ON po.id = pa.posto_id
               WHERE pa.id = draws.participant_id), '')
           WHERE participant_posto = ''"""
    )
    meta_set(conn, "postos_seeded", ts)
    if unmatched:
        print("ATENÇÃO — não encontrados para vincular ao posto:", "; ".join(unmatched))


def migrate_removed_participants(conn) -> None:
    """Remove os funcionários desligados (uma única vez), identificando-os pelo posto."""
    if meta_get(conn, "removed_participants_v1"):
        return
    for name, posto in REMOVED_PARTICIPANTS:
        row = conn.execute(
            """SELECT pa.id FROM participants pa JOIN postos po ON po.id = pa.posto_id
               WHERE pa.name=? AND po.name=? ORDER BY pa.id LIMIT 1""", (name, posto)).fetchone()
        if not row:
            continue
        if conn.execute("SELECT 1 FROM draws WHERE participant_id=? AND status='pendente'", (row["id"],)).fetchone():
            print(f"ATENÇÃO — {name} ({posto}) tem sorteio pendente e não foi removido.")
            continue
        # O histórico preserva o nome do ganhador; apenas desvincula o id.
        conn.execute("UPDATE draws SET participant_id=NULL WHERE participant_id=?", (row["id"],))
        conn.execute("DELETE FROM participants WHERE id=?", (row["id"],))
    meta_set(conn, "removed_participants_v1", now_iso())


def seed_default_prize(conn) -> None:
    """Cadastra o prêmio padrão uma única vez (se for excluído, não volta)."""
    if meta_get(conn, "default_prize_seeded"):
        return
    ts = now_iso()
    order = conn.execute("SELECT COALESCE(MAX(sort_order),0)+1 FROM prizes").fetchone()[0]
    conn.execute(
        "INSERT INTO prizes (name, description, image, quantity, sort_order, created_at, updated_at) VALUES (?,?,?,?,?,?,?)",
        (DEFAULT_PRIZE["name"], DEFAULT_PRIZE["description"], DEFAULT_PRIZE["image"],
         DEFAULT_PRIZE["quantity"], order, ts, ts))
    meta_set(conn, "default_prize_seeded", ts)


def fold(s: str) -> str:
    """Forma comparável de um nome: sem acentos, minúsculo, espaços normalizados."""
    import unicodedata
    s = unicodedata.normalize("NFD", re.sub(r"\s+", " ", s).strip())
    return "".join(c for c in s if unicodedata.category(c) != "Mn").casefold()


def posto_rows(conn) -> list[dict]:
    return [dict(r) for r in conn.execute(
        """SELECT po.id, po.name,
                  (SELECT COUNT(*) FROM participants pa WHERE pa.posto_id = po.id) AS total,
                  (SELECT COUNT(*) FROM participants pa WHERE pa.posto_id = po.id AND pa.active = 1) AS active
           FROM postos po ORDER BY po.sort_order, po.name""")]


def resolve_posto(conn, body) -> int:
    """Obtém o posto informado (posto_id existente ou posto_name para criar um novo)."""
    if body.get("posto_name") not in (None, ""):
        name = clean_name(body.get("posto_name"), "Nome do posto", 80)
        row = conn.execute("SELECT id FROM postos WHERE name=?", (name,)).fetchone()
        if row:
            return row["id"]
        order = conn.execute("SELECT COALESCE(MAX(sort_order),0)+1 FROM postos").fetchone()[0]
        return conn.execute("INSERT INTO postos (name, sort_order, created_at) VALUES (?,?,?)",
                            (name, order, now_iso())).lastrowid
    pid = body.get("posto_id")
    if isinstance(pid, bool) or not isinstance(pid, int):
        raise ApiError(400, "Selecione o posto do funcionário.", "validation")
    if not conn.execute("SELECT 1 FROM postos WHERE id=?", (pid,)).fetchone():
        raise ApiError(400, "Posto não encontrado.", "validation")
    return pid


def assert_no_duplicate(conn, name: str, posto_id: int, exclude_id=None) -> None:
    """Impede o mesmo nome duas vezes no MESMO posto (em postos diferentes é permitido)."""
    key = fold(name)
    for r in conn.execute("SELECT id, name FROM participants WHERE posto_id=?", (posto_id,)):
        if r["id"] != exclude_id and fold(r["name"]) == key:
            posto = conn.execute("SELECT name FROM postos WHERE id=?", (posto_id,)).fetchone()["name"]
            raise ApiError(409, f"“{r['name']}” já está cadastrado no {posto} (inscrição #{r['id']:03d}).", "duplicate")


def get_settings(conn) -> dict:
    out = dict(DEFAULT_SETTINGS)
    for row in conn.execute("SELECT key, value FROM settings"):
        if row["key"] in DEFAULT_SETTINGS:
            try:
                out[row["key"]] = json.loads(row["value"])
            except json.JSONDecodeError:
                pass
    return out


def meta_get(conn, key):
    row = conn.execute("SELECT value FROM meta WHERE key=?", (key,)).fetchone()
    return row["value"] if row else None


def meta_set(conn, key, value):
    conn.execute(
        "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        (key, value),
    )


# --------------------------------------------------------------------------- #
# Serialização
# --------------------------------------------------------------------------- #
def prize_rows(conn) -> list[dict]:
    rows = conn.execute(
        """
        SELECT p.*,
               (SELECT COUNT(*) FROM draws d WHERE d.prize_id = p.id AND d.status IN ('pendente','confirmado')) AS drawn
        FROM prizes p ORDER BY p.sort_order, p.id
        """
    ).fetchall()
    out = []
    for r in rows:
        available = max(0, r["quantity"] - r["drawn"])
        out.append({
            "id": r["id"], "name": r["name"], "description": r["description"], "image": r["image"],
            "quantity": r["quantity"], "drawn": r["drawn"], "available": available,
            "status": "disponivel" if available > 0 else "sorteado",
            "created_at": r["created_at"], "updated_at": r["updated_at"],
        })
    return out


def participant_rows(conn) -> list[dict]:
    rows = conn.execute(
        "SELECT pa.*, po.name AS posto FROM participants pa LEFT JOIN postos po ON po.id = pa.posto_id ORDER BY pa.id"
    ).fetchall()
    wins: dict[int, list[dict]] = {}
    for d in conn.execute(
        "SELECT id, number, participant_id, prize_name, status FROM draws "
        "WHERE status IN ('pendente','confirmado') AND participant_id IS NOT NULL ORDER BY number"
    ):
        wins.setdefault(d["participant_id"], []).append(
            {"draw_id": d["id"], "number": d["number"], "prize_name": d["prize_name"], "status": d["status"]}
        )
    return [{
        "id": r["id"], "name": r["name"], "active": bool(r["active"]),
        "posto_id": r["posto_id"], "posto": r["posto"] or "",
        "created_at": r["created_at"], "wins": wins.get(r["id"], []),
    } for r in rows]


def draw_dict(r) -> dict:
    return {
        "id": r["id"], "number": r["number"], "participant_id": r["participant_id"],
        "participant_name": r["participant_name"], "participant_posto": r["participant_posto"],
        "prize_id": r["prize_id"],
        "prize_name": r["prize_name"], "prize_image": r["prize_image"], "status": r["status"],
        "pool_size": r["pool_size"], "created_at": r["created_at"],
        "confirmed_at": r["confirmed_at"], "annulled_at": r["annulled_at"],
    }


def stats(conn) -> dict:
    p = conn.execute(
        "SELECT COUNT(*) total, COALESCE(SUM(active),0) active FROM participants"
    ).fetchone()
    prizes = prize_rows(conn)
    d = conn.execute(
        "SELECT SUM(status='confirmado') confirmed, SUM(status='pendente') pending, "
        "SUM(status='anulado') annulled FROM draws"
    ).fetchone()
    return {
        "participants_total": p["total"],
        "participants_active": p["active"],
        "participants_inactive": p["total"] - p["active"],
        "postos_total": conn.execute("SELECT COUNT(*) FROM postos").fetchone()[0],
        "eligible_now": len(eligible_pool(conn, get_settings(conn))),
        "prizes_total": len(prizes),
        "prize_units_total": sum(x["quantity"] for x in prizes),
        "prize_units_available": sum(x["available"] for x in prizes),
        "prize_units_drawn": sum(x["drawn"] for x in prizes),
        "prizes_available": sum(1 for x in prizes if x["available"] > 0),
        "prizes_drawn": sum(1 for x in prizes if x["available"] == 0),
        "draws_confirmed": d["confirmed"] or 0,
        "draws_pending": d["pending"] or 0,
        "draws_annulled": d["annulled"] or 0,
    }


def eligible_pool(conn, settings) -> list[sqlite3.Row]:
    sql = ("SELECT pa.id, pa.name, COALESCE(po.name, '') AS posto FROM participants pa "
           "LEFT JOIN postos po ON po.id = pa.posto_id WHERE pa.active = 1")
    if not settings.get("allow_multiple_wins"):
        sql += (" AND pa.id NOT IN (SELECT participant_id FROM draws WHERE status IN ('pendente','confirmado')"
                " AND participant_id IS NOT NULL)")
    return conn.execute(sql + " ORDER BY pa.id").fetchall()


# --------------------------------------------------------------------------- #
# Validação
# --------------------------------------------------------------------------- #
def clean_name(value, field="Nome", max_len=120) -> str:
    if not isinstance(value, str):
        raise ApiError(400, f"{field} é obrigatório.", "validation")
    v = re.sub(r"\s+", " ", value).strip()
    if not v:
        raise ApiError(400, f"{field} é obrigatório.", "validation")
    if len(v) > max_len:
        raise ApiError(400, f"{field} deve ter no máximo {max_len} caracteres.", "validation")
    return v


def clean_image_url(value, required=False) -> str:
    if value in (None, ""):
        if required:
            raise ApiError(400, "A fotografia do prêmio é obrigatória.", "validation")
        return ""
    if not isinstance(value, str) or not re.fullmatch(r"/(uploads/[a-f0-9]{32}\.(jpg|png|webp|gif)|assets/logos/[\w\-.]+\.png|assets/premios/[\w\-.]+\.(jpg|png|webp))", value):
        raise ApiError(400, "Imagem inválida.", "validation")
    if value.startswith("/uploads/") and not (UPLOAD_DIR / value.split("/")[-1]).is_file():
        raise ApiError(400, "Imagem não encontrada. Envie novamente.", "validation")
    return value


def clean_settings(payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError(400, "Dados inválidos.", "validation")
    out = {}
    for key, value in payload.items():
        if key not in SETTINGS_SCHEMA:
            continue
        spec = SETTINGS_SCHEMA[key]
        kind = spec[0]
        if kind == "str":
            if not isinstance(value, str):
                raise ApiError(400, f"Valor inválido para {key}.", "validation")
            v = value.strip()
            if not (spec[1] <= len(v) <= spec[2]):
                raise ApiError(400, f"O texto deve ter entre {spec[1]} e {spec[2]} caracteres.", "validation")
            out[key] = v
        elif kind == "bool":
            if not isinstance(value, bool):
                raise ApiError(400, f"Valor inválido para {key}.", "validation")
            out[key] = value
        elif kind in ("int", "float"):
            if isinstance(value, bool) or not isinstance(value, (int, float)):
                raise ApiError(400, f"Valor inválido para {key}.", "validation")
            v = int(round(value)) if kind == "int" else round(float(value), 2)
            if not (spec[1] <= v <= spec[2]):
                raise ApiError(400, f"Valor fora do intervalo permitido ({spec[1]}–{spec[2]}).", "validation")
            out[key] = v
        elif kind == "image":
            out[key] = clean_image_url(value, required=True)
    return out


def sniff_image(data: bytes) -> str | None:
    if data.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "gif"
    return None


def cleanup_upload(conn, url: str) -> None:
    """Remove um arquivo enviado se não for mais referenciado em lugar nenhum."""
    if not url or not url.startswith("/uploads/"):
        return
    used = conn.execute("SELECT 1 FROM prizes WHERE image=? UNION SELECT 1 FROM draws WHERE prize_image=?",
                        (url, url)).fetchone()
    if used:
        return
    for row in conn.execute("SELECT value FROM settings"):
        if json.loads(row["value"]) == url:
            return
    try:
        (UPLOAD_DIR / url.split("/")[-1]).unlink(missing_ok=True)
    except OSError:
        pass


# --------------------------------------------------------------------------- #
# Autenticação
# --------------------------------------------------------------------------- #
def hash_password(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 240_000)
    return f"pbkdf2_sha256$240000${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, iterations, salt_hex, digest_hex = stored.split("$")
        digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), int(iterations))
        return hmac.compare_digest(digest.hex(), digest_hex)
    except (ValueError, TypeError):
        return False


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def create_session(conn) -> str:
    token = secrets.token_urlsafe(32)
    conn.execute("INSERT INTO sessions (token_hash, expires_at) VALUES (?, ?)",
                 (token_hash(token), time.time() + SESSION_HOURS * 3600))
    return token


def check_rate_limit(ip: str) -> None:
    now = time.time()
    attempts = [t for t in LOGIN_ATTEMPTS.get(ip, []) if now - t < 60]
    LOGIN_ATTEMPTS[ip] = attempts
    if len(attempts) >= 6:
        raise ApiError(429, "Muitas tentativas. Aguarde um minuto e tente novamente.", "rate_limited")


def validate_new_password(pw) -> str:
    if not isinstance(pw, str) or len(pw) < 6:
        raise ApiError(400, "A senha deve ter pelo menos 6 caracteres.", "validation")
    if len(pw) > 128:
        raise ApiError(400, "Senha muito longa.", "validation")
    return pw


# --------------------------------------------------------------------------- #
# Exportação
# --------------------------------------------------------------------------- #
EXPORT_HEADERS = ["Nº do sorteio", "Ganhador", "Posto", "Prêmio", "Data", "Horário", "Situação",
                  "Participantes concorrendo", "Confirmado em"]
STATUS_LABEL = {"confirmado": "Confirmado", "pendente": "Pendente", "anulado": "Anulado"}


def export_rows(conn) -> list[list]:
    rows = []
    for r in conn.execute("SELECT * FROM draws ORDER BY number"):
        dt = datetime.fromisoformat(r["created_at"])
        conf = datetime.fromisoformat(r["confirmed_at"]).strftime("%d/%m/%Y %H:%M:%S") if r["confirmed_at"] else ""
        rows.append([r["number"], r["participant_name"], r["participant_posto"], r["prize_name"], dt.strftime("%d/%m/%Y"),
                     dt.strftime("%H:%M:%S"), STATUS_LABEL[r["status"]], r["pool_size"], conf])
    return rows


def build_csv(rows) -> bytes:
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";", quoting=csv.QUOTE_MINIMAL, lineterminator="\r\n")
    w.writerow(EXPORT_HEADERS)
    w.writerows(rows)
    return ("﻿" + buf.getvalue()).encode("utf-8")  # BOM para o Excel reconhecer UTF-8


def build_xlsx(rows) -> bytes:
    def col(i):
        s = ""
        i += 1
        while i:
            i, rem = divmod(i - 1, 26)
            s = chr(65 + rem) + s
        return s

    def cell(ref, value, style=0):
        st = f' s="{style}"' if style else ""
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            return f'<c r="{ref}"{st}><v>{value}</v></c>'
        return f'<c r="{ref}" t="inlineStr"{st}><is><t xml:space="preserve">{xml_escape(str(value))}</t></is></c>'

    all_rows = [EXPORT_HEADERS] + rows
    xml_rows = []
    for ri, row in enumerate(all_rows, start=1):
        cells = "".join(cell(f"{col(ci)}{ri}", v, 1 if ri == 1 else 0) for ci, v in enumerate(row))
        xml_rows.append(f'<row r="{ri}">{cells}</row>')
    widths = [14, 32, 22, 36, 12, 10, 13, 24, 20]
    cols = "".join(f'<col min="{i+1}" max="{i+1}" width="{w}" customWidth="1"/>' for i, w in enumerate(widths))
    sheet = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
             '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
             '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
             f'<cols>{cols}</cols><sheetData>{"".join(xml_rows)}</sheetData>'
             f'<autoFilter ref="A1:{col(len(EXPORT_HEADERS)-1)}{len(all_rows)}"/></worksheet>')
    styles = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
              '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
              '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>'
              '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>'
              '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
              '<fill><patternFill patternType="solid"><fgColor rgb="FF2B3A67"/></patternFill></fill></fills>'
              '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>'
              '<cellXfs count="2"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/></cellXfs></styleSheet>')
    files = {
        "[Content_Types].xml": ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
            '</Types>'),
        "_rels/.rels": ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            '</Relationships>'),
        "xl/workbook.xml": ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            '<sheets><sheet name="Histórico de sorteios" sheetId="1" r:id="rId1"/></sheets>'
            f'<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">\'Histórico de sorteios\'!$A$1:${col(len(EXPORT_HEADERS)-1)}${len(all_rows)}</definedName></definedNames>'
            '</workbook>'),
        "xl/_rels/workbook.xml.rels": ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
            '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
            '</Relationships>'),
        "xl/worksheets/sheet1.xml": sheet,
        "xl/styles.xml": styles,
    }
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, content in files.items():
            z.writestr(name, content)
    return buf.getvalue()


# --------------------------------------------------------------------------- #
# HTTP
# --------------------------------------------------------------------------- #
STATIC_ROOTS = {"assets": BASE_DIR / "assets", "css": BASE_DIR / "css", "js": BASE_DIR / "js"}
ROUTES: list[tuple[str, re.Pattern, str, bool]] = []


def route(method: str, pattern: str, auth: bool = True):
    def deco(fn):
        ROUTES.append((method, re.compile(f"^{pattern}$"), fn.__name__, auth))
        return fn
    return deco


class Handler(BaseHTTPRequestHandler):
    server_version = "SorteioWincash2M/1.0"
    protocol_version = "HTTP/1.1"

    # ------------------------------ util ---------------------------------- #
    def log_message(self, fmt, *args):
        if self.path.startswith("/api/"):
            sys.stderr.write("[%s] %s\n" % (datetime.now().strftime("%H:%M:%S"), fmt % args))

    def send_bytes(self, status, body: bytes, ctype: str, headers: dict | None = None):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def send_json(self, status, data, headers=None):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        h = {"Cache-Control": "no-store"}
        h.update(headers or {})
        self.send_bytes(status, body, "application/json; charset=utf-8", h)

    def consume_body(self, path: str) -> None:
        """Lê o corpo inteiro ANTES de processar. Isso evita sobras na conexão
        keep-alive, que corromperiam a requisição seguinte."""
        self._raw = b""
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = -1
        limit = MAX_UPLOAD_BYTES if path == "/api/uploads" else MAX_JSON_BYTES
        if length < 0 or length > limit:
            self.close_connection = True  # não lemos o corpo: encerra a conexão
            raise ApiError(413, "Arquivo muito grande." if length > 0 else "Requisição inválida.", "too_large")
        if length:
            self._raw = self.rfile.read(length)

    def read_body(self, limit: int) -> bytes:
        return getattr(self, "_raw", b"")

    def json_body(self) -> dict:
        raw = self.read_body(MAX_JSON_BYTES)
        if not raw:
            return {}
        try:
            data = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise ApiError(400, "JSON inválido.", "bad_json")
        if not isinstance(data, dict):
            raise ApiError(400, "JSON inválido.", "bad_json")
        return data

    def session_token(self) -> str | None:
        raw = self.headers.get("Cookie")
        if not raw:
            return None
        c = SimpleCookie()
        try:
            c.load(raw)
        except Exception:
            return None
        return c[SESSION_COOKIE].value if SESSION_COOKIE in c else None

    def is_authenticated(self, conn) -> bool:
        tok = self.session_token()
        if not tok:
            return False
        row = conn.execute("SELECT expires_at FROM sessions WHERE token_hash=?", (token_hash(tok),)).fetchone()
        return bool(row and row["expires_at"] > time.time())

    def cookie_header(self, token: str, max_age: int) -> str:
        return f"{SESSION_COOKIE}={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age={max_age}"

    # ------------------------------ dispatch ------------------------------ #
    def do_GET(self):
        self.dispatch("GET")

    def do_HEAD(self):
        self.dispatch("GET")

    def do_POST(self):
        self.dispatch("POST")

    def do_PUT(self):
        self.dispatch("PUT")

    def do_DELETE(self):
        self.dispatch("DELETE")

    def dispatch(self, method):
        parsed = urlparse(self.path)
        path = parsed.path
        if not path.startswith("/api/"):
            if method != "GET":
                self.close_connection = True
                return self.send_json(405, {"error": "Método não permitido."})
            return self.serve_static(path)
        try:
            self.consume_body(path)
            # Proteção CSRF: toda requisição que altera dados precisa do cabeçalho customizado.
            if method != "GET" and self.headers.get("X-Requested-With") != "SorteioApp":
                raise ApiError(403, "Requisição não autorizada.", "csrf")
            for m, rx, name, auth in ROUTES:
                if m != method:
                    continue
                match = rx.match(path)
                if not match:
                    continue
                with DB_LOCK:
                    conn = connect()
                    try:
                        if auth and not self.is_authenticated(conn):
                            raise ApiError(401, "Sessão expirada. Faça login novamente.", "unauthorized")
                        self.query = parse_qs(parsed.query)
                        result = getattr(self, name)(conn, *match.groups())
                        conn.commit()
                    except Exception:
                        conn.rollback()
                        raise
                    finally:
                        conn.close()
                if result is not None:
                    status, data, *rest = result if isinstance(result, tuple) else (200, result)
                    self.send_json(status, data, rest[0] if rest else None)
                return
            raise ApiError(404, "Recurso não encontrado.", "not_found")
        except ApiError as e:
            self.send_json(e.status, {"error": e.message, "code": e.code, **e.extra})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as e:  # pragma: no cover
            import traceback
            traceback.print_exc()
            self.send_json(500, {"error": "Erro interno no servidor.", "code": "internal", "detail": str(e)})

    def serve_static(self, path):
        path = unquote(path)
        if path in ("/", "/index.html"):
            file = BASE_DIR / "index.html"
        else:
            parts = path.strip("/").split("/", 1)
            if len(parts) != 2:
                return self.send_json(404, {"error": "Não encontrado."})
            root = UPLOAD_DIR if parts[0] == "uploads" else STATIC_ROOTS.get(parts[0])
            if root is None:
                return self.send_json(404, {"error": "Não encontrado."})
            file = (root / parts[1]).resolve()
            if root.resolve() not in file.parents:
                return self.send_json(403, {"error": "Acesso negado."})
        if not file.is_file():
            return self.send_json(404, {"error": "Não encontrado."})
        ctype = mimetypes.guess_type(file.name)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript",):
            ctype += "; charset=utf-8"
        if file.suffix == ".js":
            ctype = "text/javascript; charset=utf-8"
        cache = "public, max-age=31536000, immutable" if path.startswith("/uploads/") else "no-cache"
        self.send_bytes(200, file.read_bytes(), ctype, {"Cache-Control": cache})

    # ------------------------------ auth ---------------------------------- #
    @route("GET", "/api/public", auth=False)
    def api_public(self, conn):
        settings = get_settings(conn)
        return {
            "settings": settings,
            "stats": stats(conn),
            "prizes": prize_rows(conn),
            "auth": {
                "configured": meta_get(conn, "admin_password") is not None,
                "authenticated": self.is_authenticated(conn),
            },
        }

    @route("POST", "/api/auth/setup", auth=False)
    def api_setup(self, conn):
        if meta_get(conn, "admin_password") is not None:
            raise ApiError(409, "A senha de administrador já foi definida.", "already_configured")
        pw = validate_new_password(self.json_body().get("password"))
        meta_set(conn, "admin_password", hash_password(pw))
        token = create_session(conn)
        return 200, {"ok": True}, {"Set-Cookie": self.cookie_header(token, SESSION_HOURS * 3600)}

    @route("POST", "/api/auth/login", auth=False)
    def api_login(self, conn):
        ip = self.client_address[0]
        check_rate_limit(ip)
        stored = meta_get(conn, "admin_password")
        if stored is None:
            raise ApiError(409, "Defina a senha de administrador primeiro.", "not_configured")
        pw = self.json_body().get("password")
        if not isinstance(pw, str) or not verify_password(pw, stored):
            LOGIN_ATTEMPTS.setdefault(ip, []).append(time.time())
            raise ApiError(401, "Senha incorreta.", "invalid_password")
        LOGIN_ATTEMPTS.pop(ip, None)
        token = create_session(conn)
        return 200, {"ok": True}, {"Set-Cookie": self.cookie_header(token, SESSION_HOURS * 3600)}

    @route("POST", "/api/auth/logout", auth=False)
    def api_logout(self, conn):
        tok = self.session_token()
        if tok:
            conn.execute("DELETE FROM sessions WHERE token_hash=?", (token_hash(tok),))
        return 200, {"ok": True}, {"Set-Cookie": self.cookie_header("", 0)}

    @route("POST", "/api/auth/password")
    def api_change_password(self, conn):
        body = self.json_body()
        if not verify_password(str(body.get("current", "")), meta_get(conn, "admin_password") or ""):
            raise ApiError(400, "A senha atual está incorreta.", "invalid_password")
        meta_set(conn, "admin_password", hash_password(validate_new_password(body.get("new"))))
        # Encerra todas as outras sessões
        conn.execute("DELETE FROM sessions")
        token = create_session(conn)
        return 200, {"ok": True}, {"Set-Cookie": self.cookie_header(token, SESSION_HOURS * 3600)}

    # ------------------------------ dashboard ----------------------------- #
    @route("GET", "/api/dashboard")
    def api_dashboard(self, conn):
        recent = [draw_dict(r) for r in conn.execute("SELECT * FROM draws ORDER BY number DESC LIMIT 6")]
        return {"stats": stats(conn), "recent": recent, "prizes": prize_rows(conn)}

    # ------------------------------ participantes ------------------------- #
    @route("GET", "/api/participants")
    def api_participants(self, conn):
        return {"participants": participant_rows(conn)}

    @route("POST", "/api/participants")
    def api_participant_create(self, conn):
        body = self.json_body()
        names = body.get("names")
        if names is not None:  # cadastro em lote
            if not isinstance(names, list) or not names:
                raise ApiError(400, "Informe ao menos um nome.", "validation")
            if len(names) > 2000:
                raise ApiError(400, "Máximo de 2000 nomes por vez.", "validation")
            clean = [clean_name(n) for n in names]
        else:
            clean = [clean_name(body.get("name"))]
        active = 0 if body.get("active") is False else 1
        posto_id = resolve_posto(conn, body)
        ts = now_iso()
        ids = []
        for n in clean:
            # Verificado item a item: também barra nomes repetidos dentro do próprio lote.
            # Qualquer duplicidade desfaz o lote inteiro (transação).
            assert_no_duplicate(conn, n, posto_id)
            cur = conn.execute(
                "INSERT INTO participants (name, active, posto_id, created_at, updated_at) VALUES (?,?,?,?,?)",
                (n, active, posto_id, ts, ts))
            ids.append(cur.lastrowid)
        return 201, {"ok": True, "ids": ids, "count": len(ids), "posto_id": posto_id}

    @route("PUT", r"/api/participants/(\d+)")
    def api_participant_update(self, conn, pid):
        row = conn.execute("SELECT * FROM participants WHERE id=?", (pid,)).fetchone()
        if not row:
            raise ApiError(404, "Participante não encontrado.", "not_found")
        body = self.json_body()
        name = clean_name(body["name"]) if "name" in body else row["name"]
        active = row["active"]
        if "active" in body:
            if not isinstance(body["active"], bool):
                raise ApiError(400, "Status inválido.", "validation")
            active = 1 if body["active"] else 0
        posto_id = row["posto_id"]
        if "posto_id" in body or body.get("posto_name"):
            posto_id = resolve_posto(conn, body)
        if posto_id is not None and ("name" in body or posto_id != row["posto_id"]):
            assert_no_duplicate(conn, name, posto_id, exclude_id=row["id"])
        conn.execute("UPDATE participants SET posto_id=? WHERE id=?", (posto_id, pid))
        conn.execute("UPDATE participants SET name=?, active=?, updated_at=? WHERE id=?",
                     (name, active, now_iso(), pid))
        return {"ok": True}

    @route("DELETE", r"/api/participants/(\d+)")
    def api_participant_delete(self, conn, pid):
        if not conn.execute("SELECT 1 FROM participants WHERE id=?", (pid,)).fetchone():
            raise ApiError(404, "Participante não encontrado.", "not_found")
        if conn.execute("SELECT 1 FROM draws WHERE participant_id=? AND status='pendente'", (pid,)).fetchone():
            raise ApiError(409, "Este participante tem um sorteio pendente. Confirme o resultado antes.", "pending")
        # O histórico preserva o nome do ganhador (snapshot); apenas desvincula o id.
        conn.execute("UPDATE draws SET participant_id=NULL WHERE participant_id=?", (pid,))
        conn.execute("DELETE FROM participants WHERE id=?", (pid,))
        return {"ok": True}

    # ------------------------------ postos -------------------------------- #
    @route("GET", "/api/postos")
    def api_postos(self, conn):
        return {"postos": posto_rows(conn)}

    @route("POST", "/api/postos")
    def api_posto_create(self, conn):
        name = clean_name(self.json_body().get("name"), "Nome do posto", 80)
        if any(fold(p["name"]) == fold(name) for p in posto_rows(conn)):
            raise ApiError(409, f"O posto “{name}” já existe.", "duplicate")
        pid = resolve_posto(conn, {"posto_name": name})
        return 201, {"ok": True, "id": pid}

    @route("PUT", r"/api/postos/(\d+)")
    def api_posto_update(self, conn, pid):
        if not conn.execute("SELECT 1 FROM postos WHERE id=?", (pid,)).fetchone():
            raise ApiError(404, "Posto não encontrado.", "not_found")
        name = clean_name(self.json_body().get("name"), "Nome do posto", 80)
        if any(fold(p["name"]) == fold(name) and p["id"] != int(pid) for p in posto_rows(conn)):
            raise ApiError(409, f"O posto “{name}” já existe.", "duplicate")
        conn.execute("UPDATE postos SET name=? WHERE id=?", (name, pid))
        return {"ok": True}

    @route("DELETE", r"/api/postos/(\d+)")
    def api_posto_delete(self, conn, pid):
        if conn.execute("SELECT 1 FROM participants WHERE posto_id=?", (pid,)).fetchone():
            raise ApiError(409, "Este posto tem funcionários vinculados. Mova-os ou exclua-os antes.", "in_use")
        conn.execute("DELETE FROM postos WHERE id=?", (pid,))
        return {"ok": True}

    # ------------------------------ prêmios ------------------------------- #
    @route("GET", "/api/prizes")
    def api_prizes(self, conn):
        return {"prizes": prize_rows(conn)}

    def _prize_payload(self, body, partial=False, current=None):
        out = {}
        if not partial or "name" in body:
            out["name"] = clean_name(body.get("name"), "Nome do produto", 120)
        if not partial or "description" in body:
            d = body.get("description") or ""
            if not isinstance(d, str) or len(d.strip()) > 600:
                raise ApiError(400, "A descrição deve ter no máximo 600 caracteres.", "validation")
            out["description"] = d.strip()
        if not partial or "quantity" in body:
            q = body.get("quantity")
            if isinstance(q, bool) or not isinstance(q, int) or not (1 <= q <= 999):
                raise ApiError(400, "A quantidade deve ser um número inteiro entre 1 e 999.", "validation")
            if current is not None and q < current["drawn"]:
                raise ApiError(400, f"A quantidade não pode ser menor que o total já sorteado ({current['drawn']}).", "validation")
            out["quantity"] = q
        if not partial or "image" in body:
            out["image"] = clean_image_url(body.get("image"), required=True)
        return out

    @route("POST", "/api/prizes")
    def api_prize_create(self, conn):
        data = self._prize_payload(self.json_body())
        ts = now_iso()
        order = conn.execute("SELECT COALESCE(MAX(sort_order),0)+1 FROM prizes").fetchone()[0]
        cur = conn.execute(
            "INSERT INTO prizes (name, description, image, quantity, sort_order, created_at, updated_at) VALUES (?,?,?,?,?,?,?)",
            (data["name"], data["description"], data["image"], data["quantity"], order, ts, ts))
        return 201, {"ok": True, "id": cur.lastrowid}

    @route("PUT", r"/api/prizes/(\d+)")
    def api_prize_update(self, conn, pid):
        current = next((p for p in prize_rows(conn) if p["id"] == int(pid)), None)
        if not current:
            raise ApiError(404, "Prêmio não encontrado.", "not_found")
        data = self._prize_payload(self.json_body(), partial=True, current=current)
        if data:
            sets = ", ".join(f"{k}=?" for k in data) + ", updated_at=?"
            conn.execute(f"UPDATE prizes SET {sets} WHERE id=?", (*data.values(), now_iso(), pid))
            if "image" in data and data["image"] != current["image"]:
                cleanup_upload(conn, current["image"])
        return {"ok": True}

    @route("DELETE", r"/api/prizes/(\d+)")
    def api_prize_delete(self, conn, pid):
        row = conn.execute("SELECT * FROM prizes WHERE id=?", (pid,)).fetchone()
        if not row:
            raise ApiError(404, "Prêmio não encontrado.", "not_found")
        if conn.execute("SELECT 1 FROM draws WHERE prize_id=? AND status='pendente'", (pid,)).fetchone():
            raise ApiError(409, "Este prêmio tem um sorteio pendente. Confirme o resultado antes.", "pending")
        conn.execute("UPDATE draws SET prize_id=NULL WHERE prize_id=?", (pid,))
        conn.execute("DELETE FROM prizes WHERE id=?", (pid,))
        cleanup_upload(conn, row["image"])
        return {"ok": True}

    # ------------------------------ uploads ------------------------------- #
    @route("POST", "/api/uploads")
    def api_upload(self, conn):
        data = self.read_body(MAX_UPLOAD_BYTES)
        if not data:
            raise ApiError(400, "Nenhum arquivo enviado.", "validation")
        ext = sniff_image(data)
        if not ext:
            raise ApiError(400, "Formato não suportado. Use JPG, PNG, WEBP ou GIF.", "validation")
        name = f"{uuid.uuid4().hex}.{ext}"
        (UPLOAD_DIR / name).write_bytes(data)
        return 201, {"ok": True, "url": f"/uploads/{name}"}

    # ------------------------------ sorteios ------------------------------ #
    @route("GET", "/api/draws")
    def api_draws(self, conn):
        return {"draws": [draw_dict(r) for r in conn.execute("SELECT * FROM draws ORDER BY number DESC")]}

    @route("GET", "/api/draws/pending")
    def api_draw_pending(self, conn):
        r = conn.execute("SELECT * FROM draws WHERE status='pendente' ORDER BY number DESC LIMIT 1").fetchone()
        return {"draw": draw_dict(r) if r else None}

    @route("POST", "/api/draws")
    def api_draw_create(self, conn):
        """
        Realiza o sorteio. O ganhador é definido AQUI, no servidor, com o gerador
        criptograficamente seguro do sistema operacional (secrets.randbelow).
        A animação no navegador apenas apresenta o resultado já registrado.
        """
        body = self.json_body()
        pid = body.get("prize_id")
        if isinstance(pid, bool) or not isinstance(pid, int):
            raise ApiError(400, "Selecione um prêmio.", "validation")
        pending = conn.execute("SELECT * FROM draws WHERE status='pendente' LIMIT 1").fetchone()
        if pending:
            raise ApiError(409, "Existe um resultado pendente de confirmação.", "pending_exists",
                           {"draw": draw_dict(pending)})
        prize = next((p for p in prize_rows(conn) if p["id"] == pid), None)
        if not prize:
            raise ApiError(404, "Prêmio não encontrado.", "not_found")
        if prize["available"] <= 0:
            raise ApiError(409, "Este prêmio já foi sorteado.", "prize_unavailable")
        settings = get_settings(conn)
        pool = eligible_pool(conn, settings)
        if not pool:
            raise ApiError(409, "Não há participantes ativos aptos para o sorteio.", "no_participants")

        index = secrets.randbelow(len(pool))  # probabilidade uniforme: 1/len(pool)
        winner = pool[index]
        number = conn.execute("SELECT COALESCE(MAX(number),0)+1 FROM draws").fetchone()[0]
        cur = conn.execute(
            """INSERT INTO draws (number, participant_id, participant_name, participant_posto, prize_id, prize_name,
                                  prize_image, status, pool_size, pool_ids, random_index, created_at)
               VALUES (?,?,?,?,?,?,?,'pendente',?,?,?,?)""",
            (number, winner["id"], winner["name"], winner["posto"], prize["id"], prize["name"], prize["image"],
             len(pool), json.dumps([r["id"] for r in pool]), index, now_iso()))
        draw = draw_dict(conn.execute("SELECT * FROM draws WHERE id=?", (cur.lastrowid,)).fetchone())
        return 201, {"draw": draw, "pool": [{"name": r["name"], "posto": r["posto"]} for r in pool]}

    @route("POST", r"/api/draws/(\d+)/confirm")
    def api_draw_confirm(self, conn, did):
        r = conn.execute("SELECT * FROM draws WHERE id=?", (did,)).fetchone()
        if not r:
            raise ApiError(404, "Sorteio não encontrado.", "not_found")
        if r["status"] == "anulado":
            raise ApiError(409, "Este sorteio foi anulado e não pode ser confirmado.", "annulled")
        if r["status"] == "pendente":
            conn.execute("UPDATE draws SET status='confirmado', confirmed_at=? WHERE id=?", (now_iso(), did))
        return {"draw": draw_dict(conn.execute("SELECT * FROM draws WHERE id=?", (did,)).fetchone())}

    @route("GET", r"/api/draws/export\.(csv|xlsx)")
    def api_draw_export(self, conn, fmt):
        rows = export_rows(conn)
        stamp = datetime.now().strftime("%Y-%m-%d_%H%M")
        if fmt == "csv":
            body, ctype = build_csv(rows), "text/csv; charset=utf-8"
        else:
            body, ctype = build_xlsx(rows), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        self.send_bytes(200, body, ctype, {
            "Content-Disposition": f'attachment; filename="historico-sorteios_{stamp}.{fmt}"',
            "Cache-Control": "no-store",
        })
        return None

    # ------------------------------ configurações ------------------------- #
    @route("GET", "/api/settings")
    def api_settings(self, conn):
        return {"settings": get_settings(conn), "defaults": DEFAULT_SETTINGS}

    @route("PUT", "/api/settings")
    def api_settings_update(self, conn):
        before = get_settings(conn)
        data = clean_settings(self.json_body())
        for k, v in data.items():
            conn.execute("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                         (k, json.dumps(v)))
        for k in ("logo_wincash", "logo_2m"):
            if k in data and data[k] != before[k]:
                cleanup_upload(conn, before[k])
        return {"settings": get_settings(conn)}


HOST = "127.0.0.1"  # somente local: o sistema só é acessível neste computador


class LocalServer(ThreadingHTTPServer):
    daemon_threads = True
    # No Windows, SO_REUSEADDR deixaria DOIS programas usarem a mesma porta ao mesmo tempo.
    allow_reuse_address = os.name != "nt"


def already_running(port: int) -> bool:
    """True se o próprio sistema de sorteio já está respondendo nesta porta."""
    try:
        with urllib.request.urlopen(f"http://{HOST}:{port}/api/public", timeout=1.5) as r:
            return "settings" in json.loads(r.read().decode("utf-8"))
    except Exception:
        return False


def main():
    parser = argparse.ArgumentParser(description="Sistema de Sorteio WincashBR + 2M (somente local)")
    parser.add_argument("--port", type=int, default=8080)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()

    for stream in (sys.stdout, sys.stderr):  # console do Windows sem UTF-8
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError):
            pass
    mimetypes.add_type("text/javascript", ".js")
    mimetypes.add_type("image/webp", ".webp")

    # Já está aberto? Então só abre o navegador (evita erro ao clicar duas vezes no atalho).
    if already_running(args.port):
        url = f"http://{HOST}:{args.port}/"
        print(f"O sistema de sorteio já está em execução em {url}")
        if not args.no_browser:
            webbrowser.open(url)
        return

    init_db()
    httpd = None
    for port in range(args.port, args.port + 11):  # porta ocupada por outro programa? tenta a próxima
        try:
            httpd = LocalServer((HOST, port), Handler)
            break
        except OSError:
            if already_running(port):
                url = f"http://{HOST}:{port}/"
                print(f"O sistema de sorteio já está em execução em {url}")
                if not args.no_browser:
                    webbrowser.open(url)
                return
    if httpd is None:
        print(f"ERRO: as portas {args.port} a {args.port + 10} estão ocupadas por outros programas.")
        print("Feche-os ou rode: python server.py --port 9000")
        sys.exit(1)

    url = f"http://{HOST}:{httpd.server_address[1]}/"
    print("=" * 60)
    print("  SORTEIO ESPECIAL — WincashBR + 2M")
    print(f"  Sistema disponível em: {url}")
    print("  Acesso: somente neste computador")
    print(f"  Dados salvos em: {DB_PATH}")
    print()
    print("  NÃO FECHE ESTA JANELA enquanto estiver usando o sistema.")
    print("  Para encerrar, feche esta janela ou pressione Ctrl+C.")
    print("=" * 60, flush=True)
    if not args.no_browser:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor encerrado.")


if __name__ == "__main__":
    main()
