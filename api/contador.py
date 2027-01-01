# Contador global e agregado de downloads do DownHub (Python).
# Mesmo contrato do contador anterior: GET devolve os números, POST soma 1.
# O banco guarda só contadores agregados, nunca quem baixou o quê.
import json
import math
import os
import time
import urllib.request
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse

DIA_MS = 86_400_000
CICLO_DIAS = 15
ANCORA_MS = int(datetime(2026, 12, 28, tzinfo=timezone.utc).timestamp() * 1000)


def ciclo_atual(agora_ms):
    return math.floor((agora_ms - ANCORA_MS) / (CICLO_DIAS * DIA_MS))


def janela_do_ciclo(ciclo):
    inicio_ms = ANCORA_MS + ciclo * CICLO_DIAS * DIA_MS
    fmt = lambda ms: datetime.fromtimestamp(ms / 1000, timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')
    return {'inicio': fmt(inicio_ms), 'fim': fmt(inicio_ms + CICLO_DIAS * DIA_MS)}


def redis_pipeline(comandos):
    url = os.environ.get('KV_REST_API_URL') or os.environ.get('UPSTASH_REDIS_REST_URL')
    token = os.environ.get('KV_REST_API_TOKEN') or os.environ.get('UPSTASH_REDIS_REST_TOKEN')
    if not url or not token:
        raise RuntimeError('contador-sem-banco')
    req = urllib.request.Request(
        url.rstrip('/') + '/pipeline',
        data=json.dumps(comandos).encode(),
        headers={'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'},
        method='POST',
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        dados = json.loads(resp.read().decode())
    if not isinstance(dados, list) or any(isinstance(d, dict) and d.get('error') for d in dados):
        raise RuntimeError('contador-banco-resposta')
    return [d.get('result') if isinstance(d, dict) else None for d in dados]


def numero(valor):
    try:
        n = float(valor)
    except (TypeError, ValueError):
        return 0
    return math.floor(n) if math.isfinite(n) and n >= 0 else 0


class handler(BaseHTTPRequestHandler):
    def _json(self, status, corpo):
        dados = json.dumps(corpo).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(dados)))
        self.end_headers()
        self.wfile.write(dados)

    def _tratar(self, metodo):
        ciclo = ciclo_atual(int(time.time() * 1000))
        chave_total = 'downhub:downloads:total'
        chave_ciclo = f'downhub:downloads:ciclo:{ciclo}'
        chave_anterior = f'downhub:downloads:ciclo:{ciclo - 1}'
        try:
            if metodo == 'POST':
                origem = self.headers.get('Origin') or ''
                host = self.headers.get('Host') or ''
                if origem and host:
                    try:
                        if urlparse(origem).netloc != host:
                            return self._json(403, {'ok': False})
                    except Exception:
                        return self._json(403, {'ok': False})
                total, do_ciclo = redis_pipeline([['INCR', chave_total], ['INCR', chave_ciclo]])
                return self._json(200, {'ok': True, 'total': numero(total), 'ciclo': numero(do_ciclo)})
            total, do_ciclo, anterior = redis_pipeline([
                ['GET', chave_total], ['GET', chave_ciclo], ['GET', chave_anterior],
            ])
            janela = janela_do_ciclo(ciclo)
            return self._json(200, {
                'ok': True,
                'total': numero(total),
                'periodo': numero(do_ciclo), 'ciclo': ciclo,
                'periodoAnterior': numero(anterior),
                'inicio': janela['inicio'],
                'fim': janela['fim'],
            })
        except Exception:
            return self._json(503, {'ok': False})

    def do_GET(self):
        self._tratar('GET')

    def do_POST(self):
        self._tratar('POST')
