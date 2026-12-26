"""No real credentials or provider connections required."""

import os, unittest, time
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse
import oauth_flow as flow

BASE = "http://localhost:5218"


class OAuthTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        flow.pending.clear()
        env = patch.dict(
            os.environ,
            PLYT_GOOGLE_ID="test",
            PLYT_GOOGLE_SECRET="temporary-secret",
            PLYT_KAKAO_ID="test",
            PLYT_KAKAO_SECRET="temporary-secret",
        )
        env.start()
        self.addCleanup(env.stop)

    def test_config(self):
        for p in flow.providers:
            info, _ = flow.start(p, BASE, "/v1")
            q = parse_qs(urlparse(info["authorizationUrl"]).query)
            self.assertNotIn("temporary-secret", info["authorizationUrl"])
            self.assertEqual(q["redirect_uri"], [BASE + "/auth/callback/" + p])
            self.assertEqual(q["state"], [info["state"]])
            self.assertEqual(q["code_challenge_method"], ["S256"])
            with self.assertRaises(ValueError):
                flow.start(p, BASE, "https://example.org")
        with patch.dict(os.environ, PLYT_GOOGLE_SECRET=""):
            with self.assertRaises(LookupError):
                flow.start("google", BASE, "/v1")
        with self.assertRaises(ValueError):
            flow.start("unknown", BASE, "/v1")

    async def test_state(self):
        info, browser = flow.start("google", BASE, "/v1")
        state = info["state"]
        for p, b, s, c in [
            ("kakao", browser, state, "fake"),
            ("google", "other", state, "fake"),
            ("google", browser, "unknown", "fake"),
            ("google", browser, state, ""),
        ]:
            with self.assertRaises(ValueError):
                await flow.exchange(p, BASE, s, c, b)
        with patch("oauth_flow.time.time", return_value=time.time() + 301):
            with self.assertRaises(ValueError):
                await flow.exchange("google", BASE, state, "code", browser)
        with patch("oauth_flow.ClientSession", side_effect=TimeoutError):
            with self.assertRaises(TimeoutError):
                await flow.exchange("google", BASE, state, "code", browser)
            with self.assertRaises(ValueError):
                await flow.exchange("google", BASE, state, "code", browser)

    def test_profile(self):
        for verified in [False, "false", None, 1]:
            with self.assertRaises(KeyError):
                flow.profile(
                    "google",
                    dict(sub="1", email_verified=verified, email="a@example.org"),
                )
            with self.assertRaises(KeyError):
                flow.profile(
                    "kakao",
                    dict(
                        id=1,
                        kakao_account=dict(
                            is_email_valid=True,
                            is_email_verified=verified,
                            email="a@example.org",
                        ),
                    ),
                )
        with self.assertRaises(KeyError):
            flow.profile("kakao", dict(id=1))
        with self.assertRaises(KeyError):
            flow.profile("google", dict(sub="1", email_verified=True, email="missing"))
        with self.assertRaises(ValueError):
            flow.profile(
                "google", dict(sub="", email_verified=True, email="x@example.org")
            )
        with self.assertRaises(ValueError):
            flow.profile("kakao", dict(id=True))
        self.assertEqual(
            flow.profile(
                "google",
                dict(sub="stable", email_verified=True, email=" Ab@Example.org "),
            ),
            ("stable", "ab@example.org"),
        )


if __name__ == "__main__":
    unittest.main()
