"""Minimal client for a running QGIS with the QGIS MCP plugin (localhost:9876).

Development tool only: Ractify never needs QGIS at runtime. Used to check Ractify's
GIS results against QGIS. Frames are a 4-byte big-endian length + JSON.
"""
import json
import socket
import struct


class Qgis:
    def __init__(self, host="127.0.0.1", port=9876, timeout=120):
        self.s = socket.create_connection((host, port), timeout=timeout)

    def _recv(self, n):
        buf = b""
        while len(buf) < n:
            chunk = self.s.recv(n - len(buf))
            if not chunk:
                raise ConnectionError("QGIS closed the connection")
            buf += chunk
        return buf

    def call(self, cmd, **params):
        body = json.dumps({"type": cmd, "params": params}).encode()
        self.s.sendall(struct.pack(">I", len(body)) + body)
        (n,) = struct.unpack(">I", self._recv(4))
        reply = json.loads(self._recv(n))
        if reply.get("status") == "error":
            raise RuntimeError(f"{cmd}: {reply.get('message') or reply}")
        return reply.get("result", reply)


if __name__ == "__main__":
    q = Qgis()
    print("ping:", q.call("ping"))
    info = q.call("get_qgis_info")
    print("QGIS:", info.get("qgis_version"), "| layers:", q.call("get_layers").get("total_count", "?"))
    provs = q.call("get_processing_providers")
    print("providers:", [p.get("id") for p in (provs.get("providers", provs) if isinstance(provs, dict) else provs)])
    for s in ["buffer", "intersection", "distance", "clip", "join attributes by location", "reproject"]:
        algs = q.call("list_processing_algorithms", search=s)
        lst = algs.get("algorithms", algs) if isinstance(algs, dict) else algs
        print(f"{s!r}:", [a.get("id") for a in lst][:8])
