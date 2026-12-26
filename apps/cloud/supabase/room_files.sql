-- Apply after PLYT_v1.3.sql. Only the media service receives the private object key.
begin;
create or replace function public.plyt_remove_attachment(sender uuid, conversation uuid, attachment uuid)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,plyt13,pg_temp as $$
declare removed_key text;
begin
  perform 1 from rooms where id=conversation and deleted is null for update;
  perform must(found and member_of(sender,conversation));
  delete from files where id=attachment and room=conversation and actor=sender
    returning object_key into removed_key;
  perform must(found,'FILE_NOT_FOUND');
  delete from messages where room=conversation and actor=sender and kind='file' and ref=attachment;
  perform emit(conversation,null,'file.deleted',jsonb_build_object('fileId',attachment));
  return jsonb_build_object('objectKey',removed_key);
end $$;
revoke all on function public.plyt_remove_attachment(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.plyt_remove_attachment(uuid,uuid,uuid) to service_role;
commit;
