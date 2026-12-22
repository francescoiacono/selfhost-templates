"""Offline runtime checks, including inputs that must never reach Nginx."""
import runpy
import unittest
from pathlib import Path

resolve = runpy.run_path(str(Path(__file__).parents[1] / "runtime/hostname.py"))["resolve"]
generated = "smoke-42.up.railway.app"
custom = "forum.localtest.me"


class HostnameTest(unittest.TestCase):
    def test_selection(self):
        self.assertEqual(resolve({"RAILWAY_PUBLIC_DOMAIN": generated}), generated)
        for host in (generated, custom):
            self.assertEqual(resolve(dict(RAILWAY_PUBLIC_DOMAIN=host, SERVER_NAME=host,
                                          PIEFED_PUBLIC_HOST=host)), host)

    def test_invalid(self):
        for host in ("", " ", "localhost", "127.0.0.1", "a..net", "-bad.net", "bad-.net",
                     "abc." + "x" * 64 + ".net", "abc." * 63 + "net", "piefed.example.invalid",
                     "forum.example.org", "example.up.railway.app", "up.railway.app",
                     "a.b.up.railway.app", "healthcheck.railway.app", "redis.railway.internal",
                     "https://" + generated, generated + ":443", generated + "/", generated + ".",
                     generated + "\n", generated.upper(), "*." + generated, "${{RAILWAY_PUBLIC_DOMAIN}}"):
            with self.subTest(host=host), self.assertRaises(SystemExit):
                resolve(dict(RAILWAY_PUBLIC_DOMAIN=host, SERVER_NAME=host))

    def test_missing_or_conflicting(self):
        for env in ({}, dict(SERVER_NAME=custom), dict(RAILWAY_PUBLIC_DOMAIN=custom),
                    dict(RAILWAY_PUBLIC_DOMAIN=generated, SERVER_NAME=""),
                    dict(RAILWAY_PUBLIC_DOMAIN=generated, SERVER_NAME=custom),
                    dict(RAILWAY_PUBLIC_DOMAIN=generated, PIEFED_PUBLIC_HOST=custom),
                    dict(RAILWAY_PUBLIC_DOMAIN=generated, PIEFED_PUBLIC_HOST=generated,
                         INITIAL_ADMIN_NAME="operator")):
            with self.subTest(keys=env.keys()), self.assertRaises(SystemExit):
                resolve(env)


if __name__ == "__main__":
    unittest.main()
