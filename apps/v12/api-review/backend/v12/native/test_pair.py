"""Chrome launches this test with a one-time code on stdin, never argv."""

import asyncio, os, sys
from app import App


async def main():
    app = App()
    app.root.withdraw()
    try:
        app.code.insert(0, sys.stdin.readline().strip())
        await app.pair_web()
        assert not app.code.get()
        assert app.rooms[0]["title"] == "테스트방"
        for _ in range(300):
            if app.client.bridge.revoked:
                print(
                    "PASS Windows code sign-in, room retrieval and web revocation",
                    flush=True,
                )
                return
            await asyncio.sleep(0.1)
        raise AssertionError("device revocation not received")
    finally:
        await app.client.close()
        app.root.destroy()


if __name__ == "__main__":
    asyncio.run(main())
