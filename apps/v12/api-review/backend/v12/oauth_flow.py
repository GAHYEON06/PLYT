"""Provider calls are isolated to allow local integration tests without real credentials."""

from urllib.parse import urlencode
from base64 import urlsafe_b64encode
import oauth_keys, re, hashlib, secrets, time
from aiohttp import ClientSession, ClientTimeout

providers = {
    "google": (
        "https://accounts.google.com/o/oauth2/v2/auth",
        "https://oauth2.googleapis.com/token",
        "https://openidconnect.googleapis.com/v1/userinfo",
    ),
    "kakao": (
        "https://kauth.kakao.com/oauth/authorize",
        "https://kauth.kakao.com/oauth/token",
        "https://kapi.kakao.com/v2/user/me",
    ),
}
pending = {}


def config(provider, base):
    if provider not in providers:
        raise ValueError()
    client, secret = oauth_keys.read(provider)
    return client, secret, base + "/auth/callback/" + provider


def start(provider, base, path, intent="login", session=None):
    client, _, redirect = config(provider, base)
    if path not in ("/", "/v1"):
        raise ValueError()
    if len(pending) >= 2048:
        raise OverflowError()
    verifier = secrets.token_urlsafe(48)
    challenge = (
        urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
        .rstrip(b"=")
        .decode()
    )
    state, browser = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    pending[state] = (
        provider,
        browser,
        verifier,
        time.time() + 300,
        base,
        intent,
        session,
    )
    opts = dict(
        response_type="code",
        client_id=client,
        redirect_uri=redirect,
        state=state,
        code_challenge=challenge,
        code_challenge_method="S256",
    )
    if provider == "google":
        opts["scope"] = "openid email"
    else:
        opts["scope"] = "account_email"
    return (
        dict(
            authorizationUrl=providers[provider][0] + "?" + urlencode(opts), state=state
        ),
        browser,
    )


async def exchange(provider, base, state, code, browser):
    client, secret, redirect = config(provider, base)
    flow = pending.get(state)
    if (
        not flow
        or flow[:2] != (provider, browser)
        or flow[3] <= time.time()
        or flow[4] != base
        or not code
        or len(code) > 4096
    ):
        raise ValueError()
    pending.pop(state)
    _, token, user = providers[provider]
    form = dict(
        grant_type="authorization_code",
        client_id=client,
        client_secret=secret,
        code=code,
        redirect_uri=redirect,
        code_verifier=flow[2],
    )
    async with ClientSession(timeout=ClientTimeout(total=10)) as http:
        async with http.post(token, data=form, allow_redirects=False) as res:
            if res.status != 200:
                raise ValueError()
            token_data = await res.json()
            if (
                not isinstance(token_data, dict)
                or not isinstance(token_data.get("access_token"), str)
                or not token_data["access_token"]
            ):
                raise ValueError()
            access = token_data["access_token"]
        async with http.get(
            user, headers={"Authorization": "Bearer " + access}, allow_redirects=False
        ) as res:
            if res.status != 200:
                raise ValueError()
            data = await res.json()
    return profile(provider, data)


def profile(provider, data):
    if not isinstance(data, dict):
        raise ValueError()
    if provider == "google":
        subject = data.get("sub")
        if not isinstance(subject, str) or not subject.strip() or len(subject) > 255:
            raise ValueError()
        account = data
        verified = data.get("email_verified") is True
    else:
        if type(data.get("id")) is not int or data["id"] <= 0:
            raise ValueError()
        subject = str(data["id"])
        account = data.get("kakao_account")
        if not isinstance(account, dict):
            raise KeyError("email")
        verified = (
            account.get("is_email_verified") is True
            and account.get("is_email_valid") is True
        )
    email = account.get("email")
    if (
        not verified
        or not isinstance(email, str)
        or len(email) > 254
        or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email.strip())
    ):
        raise KeyError("email")
    return subject, email.strip().lower()
