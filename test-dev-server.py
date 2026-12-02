#!/usr/bin/env python3
"""HTTP regression tests for the local development server."""

import http.client
import os
import runpy
import tempfile
import threading
import unittest
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path


Handler = runpy.run_path(str(Path(__file__).with_name('dev-server.py')))['DevRequestHandler']


class DevServerTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.file = self.root / 'version.js'
        self.file.write_text('export const APP_VERSION = 30;\n', encoding='utf-8')
        self.stamp = 1700000000
        os.utime(self.file, (self.stamp, self.stamp))
        (self.root / 'manifest.webmanifest').write_text('{}', encoding='utf-8')
        handler = partial(Handler, directory=str(self.root))
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), handler)
        self.addCleanup(self.server.server_close)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self.thread.join)
        self.addCleanup(self.server.shutdown)

    def request(self, method, path, headers=None):
        connection = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=5)
        try:
            connection.request(method, path, headers=headers or {})
            response = connection.getresponse()
            self.assertEqual(response.getheader('Cache-Control'), 'no-store')
            return response.status, dict(response.getheaders()), response.read()
        finally:
            connection.close()

    def test_changed_content_with_same_timestamp(self):
        status, headers, body = self.request('GET', '/version.js')
        self.assertEqual(status, 200)
        self.assertIn(b'= 30;', body)
        self.assertEqual(headers['Content-type'], 'text/javascript')
        self.file.write_text('export const APP_VERSION = 31;\n', encoding='utf-8')
        os.utime(self.file, (self.stamp, self.stamp))
        status, updated_headers, body = self.request('GET', '/version.js', {
            'If-Modified-Since': headers['Last-Modified'],
        })
        self.assertEqual(status, 200)
        self.assertEqual(updated_headers['Last-Modified'], headers['Last-Modified'])
        self.assertIn(b'= 31;', body)

    def test_conditional_headers_and_head(self):
        for headers in (
            {'If-Modified-Since': 'Thu, 31 Dec 2099 23:59:59 GMT'},
            {'If-None-Match': '*'},
            {'If-Modified-Since': 'Thu, 31 Dec 2099 23:59:59 GMT', 'If-None-Match': '*'},
        ):
            with self.subTest(headers=headers):
                status, _, body = self.request('GET', '/version.js', headers)
                self.assertEqual(status, 200)
                self.assertIn(b'= 30;', body)
                status, _, body = self.request('HEAD', '/version.js', headers)
                self.assertEqual(status, 200)
                self.assertEqual(body, b'')

    def test_manifest_and_missing_file(self):
        status, headers, body = self.request('GET', '/manifest.webmanifest')
        self.assertEqual(status, 200)
        self.assertEqual(headers['Content-type'], 'application/manifest+json')
        self.assertEqual(body, b'{}')
        status, _, _ = self.request('GET', '/missing.js')
        self.assertEqual(status, 404)


if __name__ == '__main__':
    unittest.main()
