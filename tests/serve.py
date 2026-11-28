"""Servidor local para os testes: serve a pasta public/ aplicando as regras do _headers, como o Cloudflare Pages faz.

Assim os testes rodam com a mesma política de segurança (CSP) da produção.
Uso: python tests/serve.py PORTA
Com JOYTUNE_ROOT=/outra/pasta serve uma cópia (os testes de atualização mexem nela).
"""
import os, sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(os.environ.get('JOYTUNE_ROOT') or Path(__file__).resolve().parent.parent / 'public')


def parse_headers(text):
    """Lê o formato do _headers: uma linha de caminho e, recuadas abaixo dela, linhas 'Nome: valor'."""
    rules, current = [], None
    for line in text.splitlines():
        if not line.strip() or line.lstrip().startswith('#'):
            continue
        if not line[0].isspace():
            current = (line.strip(), [])
            rules.append(current)
        elif current and ':' in line:
            name, value = line.strip().split(':', 1)
            current[1].append((name.strip(), value.strip()))
    return rules


def matches(pattern, path):
    if pattern.endswith('*'):
        return path.startswith(pattern[:-1])
    return path == pattern


class Handler(SimpleHTTPRequestHandler):
    rules = parse_headers((ROOT / '_headers').read_text(encoding='utf-8'))
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.webmanifest': 'application/manifest+json'}

    def end_headers(self):
        path = self.path.split('?', 1)[0].split('#', 1)[0]
        for pattern, headers in self.rules:
            if matches(pattern, path):
                for name, value in headers:
                    if name.lower() != 'content-type':
                        self.send_header(name, value)
        super().end_headers()

    def log_message(self, *args):
        pass


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    ThreadingHTTPServer(('127.0.0.1', port), partial(Handler, directory=str(ROOT))).serve_forever()
