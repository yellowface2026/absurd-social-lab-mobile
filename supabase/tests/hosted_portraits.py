"""Approved mobile-only acceptance. Uses two confirmed testers and synthetic JPEGs."""
import getpass
import io
import json
import sys
import warnings
from urllib.error import HTTPError
from urllib.request import Request
from uuid import UUID, uuid4

from hosted import ORIGIN, PROJECT, Stop, Suite, check


def sample(color):
    from PIL import Image
    out = io.BytesIO()
    Image.new("RGB", (24, 16), color).save(out, "JPEG")
    return out.getvalue()


class PortraitSuite(Suite):
    def binary(self, who, path, headers=None, data=None, method="POST"):
        h = {"apikey": self.key, **(headers or {})}
        if who:
            h["Authorization"] = "Bearer " + self.sessions[who]
        req = Request(ORIGIN + path, data=data, method=method, headers=h)
        try:
            response = self.http.open(req, timeout=30)
        except HTTPError as exc:
            response = exc
        with response:
            return response.status, response.read(), response.headers

    def portrait(self, who, action, cid, prior=None, audience="private", data=None, expected=(200,)):
        headers = {"x-action": action, "x-character": cid, "x-audience": audience}
        if prior:
            headers["x-prior"] = prior
        if data is not None:
            headers["Content-Type"] = "image/jpeg"
        status, payload, h = self.binary(who, "/functions/v1/portrait", headers, data)
        check(status in expected, f"Unexpected portrait {action} status {status}")
        if status != 200:
            return
        if action == "read":
            check(payload.startswith(b"\xff\xd8\xff") and "no-store" in h.get("Cache-Control", ""),
                  "Expected a private JPEG")
            return payload
        result = json.loads(payload)
        path = result["path"]
        if action == "upload":
            check(path == cid + "/" + str(UUID(path[37:-4])) + ".jpg" and path != prior
                  and all(uid not in path for uid in self.users.values()),
                  "Expected a new character-scoped filename")
        else:
            check(path is None, "Removal unconfirmed")
        return path

    def exercise(self):
        image = sample("gold")
        for who in ("A", "B"):
            self.login(who)
        check(self.users["A"] != self.users["B"], "Two distinct test accounts required")
        original = {who: self.owned_ids(who) for who in self.sessions}
        for owner, reader in (("A", "B"), ("B", "A")):
            self.create_pair(owner)
            cid, _ = self.characters[owner]
            self.portrait(owner, "upload", cid, data=b"not a JPEG", expected=(422,))
            path = self.portrait(owner, "upload", cid, data=image)
            check(self.owned_ids(owner) == original[owner] | {cid}, "Private owner recovery failed")
            row, = self.rows(owner, "characters", id=cid)
            check(row["portrait_path"] == path, "Owner portrait missing")
            first = self.portrait(owner, "read", cid, path)
            self.portrait(None, "read", cid, path, expected=(401, 403))
            self.portrait(reader, "read", cid, path, expected=(404,))
            check(not self.rows(reader, "characters", id=cid), "Private photo reference visible")
            print(f"PASS {owner} private portrait and anonymous denial", flush=True)
            self.rows(owner, "characters", "PATCH", {"visibility": "community"}, id=cid)
            self.rows(owner, "dispatches", "PATCH", {"visibility": "community"}, id=self.posts[owner])
            check(cid in self.owned_ids(owner) and cid not in self.owned_ids(reader), "Wrong owner")
            row, = self.rows(reader, "characters", id=cid, visibility="community")
            check(row["portrait_path"] == path, "Shared author missing portrait")
            check(self.portrait(reader, "read", cid, path) == first, "Shared JPEG mismatch")
            self.portrait(reader, "upload", cid, path, "community", image, (403,))
            self.portrait(reader, "remove", cid, path, "community", expected=(403,))
            self.portrait(owner, "upload", cid, path, "private", image, (409,))
            for who in (owner, reader):
                status, _ = self.request(who, "POST", "/rest/v1/rpc/reserve_portrait",
                                         {"target_id": cid}, {"Content-Profile": "asl_social"})
                check(status in (403, 404), "Member reserved an object directly")
                for method, name in (("POST", f"{cid}/{uuid4()}.jpg"), ("PUT", path)):
                    status, _, _ = self.binary(who, "/storage/v1/object/asl-portraits/" + name,
                                               {"Content-Type": "image/jpeg"}, sample("blue"), method)
                    check(status in (400, 401, 403, 404), "Direct Storage write not denied")
                status, _, _ = self.binary(who, "/storage/v1/object/authenticated/asl-portraits/" + path,
                                           method="GET")
                check(status in (400, 401, 403, 404), "Direct download not denied")
                status, listing = self.request(who, "POST", "/storage/v1/object/list/asl-portraits",
                                               {"prefix": cid + "/"})
                check((status == 200 and listing == []) or status in (400, 401, 403, 404),
                      "Direct listing not denied")
            status, result = self.request(reader, "DELETE", "/storage/v1/object/asl-portraits",
                                          {"prefixes": [path]})
            check(status in (400, 401, 403, 404) or (status == 200 and result == []), "Foreign deletion")
            check(self.portrait(owner, "read", cid, path) == first, "Denied operation changed portrait")
            print(f"PASS {owner} shared read, blocked foreign edits and direct Storage access", flush=True)
            replacement = self.portrait(owner, "upload", cid, path, "community", sample("green"))
            self.portrait(reader, "read", cid, path, expected=(404,))
            self.portrait(owner, "remove", cid, path, "community", expected=(409,))
            check(self.portrait(reader, "read", cid, replacement) != first, "Stale image")
            self.rows(owner, "characters", "PATCH", {"visibility": "private"}, id=cid)
            self.portrait(reader, "read", cid, replacement, expected=(404,))
            self.portrait(owner, "remove", cid, replacement)
            self.portrait(owner, "read", cid, replacement, expected=(404,))
            row, = self.rows(owner, "characters", id=cid)
            check(row["portrait_path"] is None, "Removal left a reference")
            self.remove_pair(owner)
            check(self.owned_ids(owner) == original[owner], "Cleanup incomplete")
            print(f"PASS owner {owner}, private and shared reads, denial, replacement, withdrawal and removal")


if __name__ == "__main__":
    try:
        if sys.argv[1:] != ["--approved", PROJECT] or not sys.stdin.isatty():
            raise Stop("Requires explicit portrait test approval and an interactive terminal")
        warnings.simplefilter("error", getpass.GetPassWarning)
        suite = PortraitSuite()
        print(f"Target {PROJECT}. Temporary community portraits and posts. Marker {suite.marker}")
        check(input("Type the marker to authorize this run: ").strip() == suite.marker, "Cancelled")
        try:
            suite.exercise()
        finally:
            if not suite.finish():
                raise Stop("Review cleanup before any further run")
    except Stop as exc:
        sys.exit(str(exc))
    except (Exception, KeyboardInterrupt):
        sys.exit("Stopped. Check the marker and portrait cleanup queue before retrying.")
