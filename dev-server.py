#!/usr/bin/env python3
"""Local static server for Kongbu, without HTTP caching."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class DevRequestHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        '.js': 'text/javascript',
        '.mjs': 'text/javascript',
        '.webmanifest': 'application/manifest+json',
    }

    def send_head(self):
        # Always send the current file, even when an existing browser cache
        # sends conditional headers and an extracted ZIP preserves timestamps.
        for header in ('If-Modified-Since', 'If-None-Match'):
            if header in self.headers:
                del self.headers[header]
        return super().send_head()

    def end_headers(self):
        # This applies to HTTP caching only, not the Service Worker's
        # explicit Cache Storage entries used to test the production PWA.
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


def main():
    root = Path(__file__).resolve().parent
    handler = partial(DevRequestHandler, directory=str(root))
    # Loopback only: do not expose the development directory to the LAN.
    with ThreadingHTTPServer(('127.0.0.1', 8000), handler) as server:
        print('Kongbu development server: http://localhost:8000/', flush=True)
        print('HTTP cache disabled; Service Worker unchanged.', flush=True)
        print('Press Ctrl+C to stop.', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
