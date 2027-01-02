import { createClient } from "@supabase/supabase-js";
import { randomUUID, createHmac } from "node:crypto";
import { makeAdapter } from "./adapter.mjs";
export const origin = new URL(
  process.env.PLYT_ORIGIN || "https://plyt-cloud-06.vercel.app",
).origin;
export function allowedOrigin(value) {
  if (!value || value === origin) return true;
  return [process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_URL]
    .some((host) => host && value === "https://" + host);
}
const url = process.env.SUPABASE_URL.trim(),
  key = process.env.SUPABASE_PUBLISHABLE_KEY.trim();
const secret = process.env.SUPABASE_SERVICE_ROLE_KEY.trim();
export const mac = (value) =>
  createHmac("sha256", secret)
    .update("plyt-v1:" + value)
    .digest("base64url");
export function client(storage) {
  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: !!storage,
      storage,
      detectSessionInUrl: false,
      flowType: "pkce",
    },
  });
}
export const admin = createClient(url, secret, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
  },
});
const bucket = admin.storage.from("plyt13-private");
export function ensure(condition, code = "FORBIDDEN") {
  if (!condition) throw Error(code);
}
export function checked({ data, error }) {
  if (error) throw Error(error.message);
  return data;
}
export async function worker(task, p, extra = false) {
  return checked(
    await admin.rpc(extra ? "plyt_extra" : "plyt_worker", { task, p }),
  );
}
export async function authenticated(token) {
  ensure(
    typeof token === "string" &&
      token.split(".").length === 3 &&
      token.length < 8192,
    "SESSION_EXPIRED",
  );
  const db = client();
  const { data, error } = await db.auth.setSession({
    access_token: token,
    refresh_token: "unused",
  });
  ensure(
    !error && data?.user && data.session?.access_token === token,
    "SESSION_EXPIRED",
  );
  return db;
}
export function adapter(db, redirect) {
  const rpc = async (op, p) => checked(await db.rpc("plyt_api", { op, p }));
  async function signed(path, ttl = 180) {
    return checked(await bucket.createSignedUrl(path, ttl)).signedUrl;
  }
  async function gateway(op, p) {
    if (op === 64) {
      const clip = await rpc(64, { token: p.token });
      const { objectKey } = await worker("resolve", { token: p.token });
      return { clip, playbackUrl: await signed(objectKey) };
    }
    const user = (await db.auth.getSession()).data.session?.user;
    ensure(user, "SESSION_EXPIRED");
    const userId = user.id;
    const studio = async (task, payload) => {
      const response=await admin.rpc("plyt_studio",{task,actor_id:userId,p:payload});
      if(response.error?.code==="PGRST202"){
        if(task==="popular")return rpc(66,{...payload,sort:"popular"});
        if(task==="games")return [];
        if(task==="list" && op===115){
          if(!p.liveId)return {items:[],studioAvailable:false};
          const live=await rpc(35,{liveId:p.liveId});
          const stream=live?.streams?.find(x=>x.id===payload.streamId);
          return {items:[],publisher:stream?.actor,studioAvailable:false};
        }
      }
      return checked(response);
    };
    if (op === 118) return studio("popular",{limit:p.limit,cursor:p.cursor});
    if (op === 116) return studio("games",{});
    if (op === 115) {
      const data=await studio("list",{streamId:p.streamId});
      let creatorUrl;
      try {
        const approved=JSON.parse(process.env.PLYT_CREATOR_LINKS || "{}")[data.publisher];
        const url=new URL(approved);
        if(typeof approved==="string" && approved.startsWith("https://") && url.protocol==="https:"&&!url.username&&!url.password)creatorUrl=url.href;
      } catch {}
      return {items:data.items,creatorUrl,studioAvailable:data.studioAvailable!==false};
    }
    if (op === 114) {
      ensure(p instanceof FormData,'INVALID_INPUT');
      const file=p.get("file"), durationMs=Number(p.get("durationMs"));
      const title=String(p.get("title")||"").trim(), visibility=p.get("visibility"), streamId=p.get("streamId");
      ensure(file && file.size>32 && file.size<=4000000,"FILE_SIZE");
      ensure(Number.isInteger(durationMs)&&durationMs>=1000&&durationMs<=120000&&title.length>0&&title.length<=80&&["private","public"].includes(visibility),"INVALID_INPUT");
      const bytes=Buffer.from(await file.arrayBuffer());
      const ext=bytes.toString("ascii",4,8)==="ftyp"?"mp4":bytes.readUInt32BE(0)===0x1a45dfa3?"webm":null;
      ensure(ext,"INVALID_VIDEO");
      await studio("list",{streamId});
      const objectKey=userId+"/studio/"+randomUUID()+"."+ext;
      checked(await bucket.upload(objectKey,bytes,{contentType:"video/"+ext}));
      try { return await studio("save",{title,visibility,streamId,durationMs,objectKey}); }
      catch(e){await bucket.remove([objectKey]);throw e}
    }
    if (op === 113) {
      const { objectKey } = checked(
        await admin.rpc("plyt_remove_attachment", {
          sender: userId,
          conversation: p.conversationId,
          attachment: p.fileId,
        }),
      );
      ensure(objectKey && typeof objectKey === "string", "FILE_NOT_FOUND");
      const removed = checked(await bucket.remove([objectKey]));
      ensure(removed.length === 1, "STORAGE_DELETE_FAILED");
      return { done: true };
    }
    if (op === 110 || op === 111 || op === 112) {
      const folder = userId + "/recordings";
      const list = async () =>
        checked(
          await bucket.list(folder, {
            limit: 10,
            sortBy: { column: "created_at", order: "desc" },
          }),
        );
      if (op === 111) {
        const files = await list();
        const urls = files.length
          ? checked(
              await bucket.createSignedUrls(
                files.map((f) => folder + "/" + f.name),
                600,
              ),
            )
          : [];
        return {
          items: files.map((f, i) => ({
            id: f.name,
            createdAt: f.created_at,
            playbackUrl: urls[i].signedUrl,
          })),
        };
      }
      if (op === 112) {
        ensure(
          typeof p.id === "string" && /^[0-9a-f-]{36}\.(mp4|webm)$/.test(p.id),
        );
        checked(await bucket.remove([folder + "/" + p.id]));
        return { done: true };
      }
      const file = p.get("file");
      ensure(file && file.size > 32 && file.size <= 4000000, "FILE_SIZE");
      const bytes = Buffer.from(await file.arrayBuffer());
      const ext =
        bytes.toString("ascii", 4, 8) === "ftyp"
          ? "mp4"
          : bytes.readUInt32BE(0) === 0x1a45dfa3
            ? "webm"
            : null;
      ensure(ext, "INVALID_VIDEO");
      ensure((await list()).length < 5, "CLIP_LIMIT");
      const id = randomUUID() + "." + ext;
      checked(
        await bucket.upload(folder + "/" + id, bytes, {
          contentType: "video/" + ext,
        }),
      );
      return { id };
    }
    if (op === 48)
      return {
        url: await signed(
          (await worker("asset", { userId, id: p.assetId }, true)).key,
          900,
        ),
      };
    if (op === 31) {
      const { objectKey } = await worker("resolve", {
        userId,
        roomId: p.conversationId,
        fileId: p.fileId,
      });
      return {
        content: Buffer.from(
          await checked(await bucket.download(objectKey)).arrayBuffer(),
        ).toString("base64"),
      };
    }
    if (op === 32 || op === 47) {
      const file = p.get("file");
      ensure(file && file.size > 0 && file.size <= 2000000, "FILE_SIZE");
      let bytes = Buffer.from(await file.arrayBuffer()),
        asset,
        roomId = p.get("conversationId");
      if (op === 47) {
        const sharp = (await import("sharp")).default;
        const image = sharp(bytes, { limitInputPixels: 12000000 });
        ensure(
          ["png", "jpeg", "webp"].includes((await image.metadata()).format),
          "INVALID_IMAGE",
        );
        bytes = await image
          .rotate()
          .resize({
            width: 1024,
            height: 1024,
            fit: "inside",
            withoutEnlargement: true,
          })
          .jpeg()
          .toBuffer();
        asset = await rpc(47, { usage: p.get("usage") });
      } else await rpc(31, { conversationId: roomId, limit: 1 });
      const objectKey = userId + "/" + randomUUID() + (asset ? ".jpg" : "");
      checked(
        await bucket.upload(objectKey, bytes, {
          contentType: asset ? "image/jpeg" : "application/octet-stream",
        }),
      );
      try {
        if (asset) {
          await worker("asset", {
            id: asset.id,
            status: "approved",
            objectKey,
          });
          return { ...asset, status: "approved" };
        }
        return await worker("file", {
          roomId,
          userId,
          objectKey,
          bytes: bytes.length,
          filename: file.name.slice(0, 160),
        });
      } catch (e) {
        await bucket.remove([objectKey]);
        throw e;
      }
    }
    if (op === 67 || op === 60) {
      const { objectKey } = await worker("resolve", {
        userId,
        clipId: p.clipId,
        roomId: p.roomId,
      });
      const clip = await rpc(op, p);
      if (op === 60) {
        checked(await bucket.remove([objectKey]));
        return clip;
      }
      return { clip, playbackUrl: await signed(objectKey, 600) };
    }
    if (op === 90) {
      ensure(
        p.confirmUserId === userId &&
          Date.now() - Date.parse(user.last_sign_in_at) < 300000,
        "RELOGIN_REQUIRED",
      );
      await worker("retire", { userId }, true);
      checked(
        await admin.auth.admin.updateUserById(userId, {
          ban_duration: "876000h",
        }),
      );
      return { done: true };
    }
    if (op === 40) return rpc(40, p);
    throw Error("DIRECT_MEDIA_ONLY");
  }
  return { rpc, gateway, ...makeAdapter(db, origin, "", redirect, gateway) };
}

export function relayConfig(userId) {
      const urls = (process.env.PLYT_TURN_URLS || "").split(",").map(x=>x.trim()).filter(x=>/^turns?:[a-z0-9.-]+(:[0-9]+)?(\?transport=(udp|tcp))?$/i.test(x));
      if (!urls.length || !process.env.PLYT_TURN_SECRET) return {iceServers:[]};
      const username = String(Math.floor(Date.now()/1000)+3600)+":"+userId;
      const credential=createHmac("sha1",process.env.PLYT_TURN_SECRET).update(username).digest("base64");
      return {iceServers:[{urls,username,credential}]};
    }
