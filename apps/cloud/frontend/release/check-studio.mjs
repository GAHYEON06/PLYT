// Run after release/prepare.mjs. No production secrets or network are used.
import assert from "node:assert/strict";
Object.assign(process.env,{
  SUPABASE_URL:"https://test.invalid",SUPABASE_PUBLISHABLE_KEY:"mock",
  SUPABASE_SERVICE_ROLE_KEY:"mock",PLYT_TURN_URLS:"",PLYT_TURN_SECRET:"",
});
const seen=[];
let fail=false;
globalThis.fetch=async (input,init)=>{
  const path=new URL(String(input)).pathname;
  if(path.endsWith("/rpc/plyt_studio")){
    const {task,p,actor_id}=JSON.parse(init.body);
    assert.equal(actor_id,"current");
    seen.push(task);
    if(task==="list")return Response.json({publisher:"caster",items:[]});
    assert.equal(task,"save");
    assert.equal(p.visibility,"public");
    assert.match(p.objectKey,/^current\/studio\/[a-f0-9-]+\.webm$/);
    return fail?Response.json({message:"EDIT_EXPIRED"},{status:400}):Response.json({clipId:"saved"});
  }
  if(path.includes("/storage/v1/object/")){
    seen.push(init.method);
    return Response.json({Key:"object"});
  }
  throw Error("unexpected "+path);
};
const {adapter,relayConfig}=await import("../.publish/services.mjs");
const {gateway}=adapter({auth:{getSession:async()=>({data:{session:{user:{id:"current"}}}})}});
assert.deepEqual(relayConfig("current").iceServers,[]);
process.env.PLYT_TURN_URLS="turn:relay.invalid:3478?transport=udp,turns:relay.invalid:5349,https://invalid";
process.env.PLYT_TURN_SECRET="test-only";
const relay=relayConfig("current").iceServers[0];
assert.equal(relay.urls.length,2);
assert.match(relay.username,/^[0-9]+:current$/);
assert.ok(relay.credential && !JSON.stringify(relay).includes("test-only"));
process.env.PLYT_CREATOR_LINKS='{"caster":"https://example.org/creator"}';
assert.equal((await gateway(115,{streamId:"a"})).creatorUrl,"https://example.org/creator");
process.env.PLYT_CREATOR_LINKS='{"caster":"https://name@example.org"}';
assert.equal((await gateway(115,{streamId:"a"})).creatorUrl,undefined);
const form=new FormData();
form.set("title","테스트");form.set("visibility","public");form.set("streamId","a");
form.set("durationMs","120001");
form.set("file",new Blob([new Uint8Array([26,69,223,163,...Array(40).fill(0)])]),"clip.webm");
await assert.rejects(gateway(114,form),/INVALID_INPUT/);
form.set("durationMs","120000");
assert.equal((await gateway(114,form)).clipId,"saved");
fail=true;
await assert.rejects(gateway(114,form),/EDIT_EXPIRED/);
assert.deepEqual(seen.slice(-4),["list","POST","save","DELETE"]);
console.log("PASS: relay credentials, creator links, clip upload, validation and cleanup");
