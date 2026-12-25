"""Rehearse the hosted checks with synthetic identities over the fixture socket."""
import http.client
import json
import os
import re
import secrets
import socket
import sys

from hosted import Suite, check

directory = os.environ["PGHOST"]
check(re.fullmatch(r"/tmp/asl-postgres\.[A-Za-z0-9]{8}", directory), "Expected disposable cluster")


class LocalSuite(Suite):
    def __init__(self):
        self.marker = "ASL-QA-" + secrets.token_hex(8)
        self.characters, self.posts, self.users = {}, {}, {}
        self.sessions = json.load(sys.stdin)

    def request(self, who, method, path, body=None, headers=None):
        check(path.startswith("/rest/v1/"), "Only local REST calls")
        h = {"Content-Type": "application/json", **(headers or {})}
        if who:
            h["Authorization"] = "Bearer " + self.sessions[who]
        with socket.socket(socket.AF_UNIX) as sock:
            sock.settimeout(10)
            sock.connect(directory + "/rest.sock")
            conn = http.client.HTTPConnection("fixture.invalid")
            conn.sock = sock
            conn.request(method, path[len("/rest/v1"):], json.dumps(body) if body else None, h)
            response = conn.getresponse()
            raw = response.read()
            return response.status, json.loads(raw) if raw else None


suite = LocalSuite()
for member in ("A", "B"):
    suite.create_pair(member)
    for table, uid in (("characters", suite.characters[member][0]), ("dispatches", suite.posts[member])):
        suite.rows(member, table, "PATCH", {"visibility": "community"}, id=uid)
suite.interactions("A", "B")
suite.interactions("B", "A")
suite.remove_pair("A")
suite.remove_pair("B")
print("PASS: hosted interaction suite rehearsal and cleanup on synthetic members")
