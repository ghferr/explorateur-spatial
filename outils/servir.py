"""Sert site/ sur http://127.0.0.1:8123, pour essayer sur ce PC ou, par USB, sur le téléphone (voir LISEZMOI.md)."""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class Fichiers(SimpleHTTPRequestHandler):
    # Types fixés ici : sous Windows, le registre peut annoncer du texte brut pour les .js, que le navigateur refuse alors.
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".webmanifest": "application/manifest+json"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


class Serveur(ThreadingHTTPServer):
    request_queue_size = 128  # 5 par défaut : la page demande plus de trente fichiers d'un coup, et ceux de trop étaient refusés


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8123
    site = Path(__file__).resolve().parent.parent / "site"
    print(f"http://127.0.0.1:{port}  (Ctrl+C pour arrêter)")
    Serveur(("127.0.0.1", port), partial(Fichiers, directory=str(site))).serve_forever()
