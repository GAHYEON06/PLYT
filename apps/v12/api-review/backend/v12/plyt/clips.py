"""Edit cancellation, encoding submissions, job status and retry."""

from .access import live
from .common import ack, at, check, conflict, permit, public, uid
from .config import ROOT
from .context import RequestContext
from .database import D, get
from .jobs import capacity, reserve, schedule
from .media_bridge import pipeline


async def dispatch(ctx: RequestContext):
    operation = ctx.operation
    user_id = ctx.user
    body = ctx.body
    params = ctx.request.match_info
    if operation in (54, 55):
        e = params["editId"]
        obj = get("edits", e)
        permit(obj["_owner"] == user_id)
        live_id = obj.get("streamId",obj["liveId"])
        x = live(user_id, live_id)
        check(obj["expiresAt"] > at() and x["state"] != "ended", 410, "EDIT_EXPIRED")
        if operation == 54:
            obj["expiresAt"] = at()
            if not obj.get("_job"):
                try:
                    pipeline.cancel(ROOT / live_id, e)
                except (PermissionError, FileNotFoundError, BlockingIOError):
                    # Expired snapshots are retired by scheduled cleanup.
                    pass
            return ack
        a, z = body["startMs"], body["endMs"]
        check(obj["earliestMs"] <= a < z <= obj["anchorMs"], 416, "OUT_OF_WINDOW")
        check(z - a >= 1000, 400, "CLIP_TOO_SHORT")
        if obj.get("_job"):
            prior = get("jobs", obj["_job"])
            conflict(prior["_body"] == body)
            return public(prior)
        for prior in reversed(D["jobs"].values()):
            if (
                prior["_owner"] == user_id
                and prior["_live"] == live_id
                and prior.get("_generation") == obj.get("_generation")
                and prior["_body"] == body
                and (
                    prior["status"] in ("queued", "encoding")
                    or prior.get("clipId") in D["clips"]
                )
            ):
                return public(prior)
        capacity(user_id)
        j = uid()
        reserve(live_id, e, j)
        obj["_job"] = j
        D["jobs"][j] = dict(
            jobId=j,
            status="queued",
            _owner=user_id,
            _generation=obj.get("_generation"),
            _edit=e,
            _body=body,
            _live=live_id,
            _room=x["roomId"],
        )
        schedule()
        return public(D["jobs"][j])
    if operation in (56, 57):
        j = params["jobId"]
        job = get("jobs", j)
        permit(job["_owner"] == user_id)
        if operation == 57:
            conflict(job["status"] == "failed")
            if job.get("_retry"):
                return public(get("jobs", job["_retry"]))
            capacity(user_id)
            j = uid()
            reserve(job["_live"], job["_edit"], j)
            retry = dict(job, jobId=j, status="queued")
            retry.pop("failureCode", None)
            job["_retry"] = j
            D["edits"][job["_edit"]]["_job"] = j
            D["jobs"][j] = job = retry
            schedule()
        return public(job)
