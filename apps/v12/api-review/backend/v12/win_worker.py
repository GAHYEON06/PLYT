"""Private child of launch.py. Parent pipe closes on orderly stop or parent exit."""

import asyncio, os, sys, threading
from aiohttp import web
import server


async def main():
    app = server.create()
    lan = None
    if os.getenv("PLYT_LAN_ADDRESS"):
        from lan_site import Lan

        lan = Lan(os.environ["PLYT_LAN_ADDRESS"], os.getenv("PLYT_LAN_PORT", "5443"))
        lan.install(app)

    async def health(req):
        server.db.execute("select 1").fetchone()
        return web.json_response(
            {
                "service": "plyt-v12",
                "instance": os.environ["PLYT_INSTANCE"],
                "database": "ready",
            },
            headers={"Cache-Control": "no-store"},
        )

    app.router.add_get("/api/v1/health", health)

    async def shut(app):
        for ws in list(server.sockets):
            await ws.close(code=1001)

    app.on_shutdown.append(shut)
    runner = web.AppRunner(app, access_log=None, shutdown_timeout=8)
    await runner.setup()
    online_runner = None
    if (server.HERE / "online.enabled").is_file():
        import online
        online_runner = web.AppRunner(online.create(),access_log=None,shutdown_timeout=3)
        await online_runner.setup()
        await web.TCPSite(online_runner,"127.0.0.1",18139).start()
    done = asyncio.Event()
    loop = asyncio.get_running_loop()

    def monitor():
        sys.stdin.buffer.readline()
        loop.call_soon_threadsafe(done.set)

    threading.Thread(target=monitor, daemon=True).start()
    try:
        if lan:
            await web.TCPSite(runner, lan.ip, lan.port, ssl_context=lan.ssl).start()
        await web.TCPSite(runner, "127.0.0.1", int(os.environ["PLYT_PORT"])).start()
        await done.wait()
    finally:
        if online_runner:
            await online_runner.cleanup()
        await runner.cleanup()
        pending = [
            t
            for t in asyncio.all_tasks()
            if getattr(t.get_coro(), "cr_code", None) is server.encode.__code__
        ]
        if pending:
            # Unfinished jobs keep their persisted state for the next launch.
            _, unfinished = await asyncio.wait(pending, timeout=12)
            for task in unfinished:
                task.cancel()
            await asyncio.gather(*pending, return_exceptions=True)
        server.db.close()
        print("Database closed.", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
