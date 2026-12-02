\set ON_ERROR_STOP on
begin;
\ir ../../supabase/migrations/20261115001540_v3_line_group_picker.sql
do $$
begin
  perform public.v3_line_group_event('channel','group',now(),true);
  perform public.v3_line_group_event('channel','group',now() + interval '1 second',false);
  perform public.v3_line_group_event('channel','group',now(),true);
  perform public.v3_line_group_event('channel','group',now() + interval '1 second',true);
  if exists(select from public.v3_line_group_candidates where present) then
    raise exception 'Old or duplicate join restored a departed group';
  end if;
  perform public.v3_line_group_event('channel','group',now() + interval '2 seconds',true);
  if (select count(*) from public.v3_line_group_candidates where present) <> 1 then
    raise exception 'New invite not recorded';
  end if;
  if has_table_privilege('authenticated','public.v3_line_group_candidates','select')
    or has_function_privilege('authenticated','public.v3_line_group_event(text,text,timestamptz,boolean)','execute')
  then raise exception 'Unexpected access to LINE candidates'; end if;
end $$;
rollback;
