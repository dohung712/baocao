\set ON_ERROR_STOP on
begin;
\ir ../../supabase/migrations/20261115001520_v3_line_digest.sql
insert into public.private_settings values ('SUPER351_LINE_DIGEST', jsonb_build_object(
  'room','linked','enabled',true,'started',now() - interval '10 days','resumed',now() - interval '10 days')::text);
do $$
declare a jsonb;
begin
  perform public.v3_line_record('other','1','alpha',now(),'Other LINE room');
  perform public.v3_line_record('linked','2','alpha',now(),'Text one');
  perform public.v3_line_record('linked','2','alpha',now(),'Duplicate');
  perform public.v3_line_record('linked','3','beta',now(),'Text two');
  perform public.v3_line_record('linked','4','alpha',now() - interval '8 days','Previous week');
  a := public.v3_line_digest_sample('linked',now() - interval '7 days',null);
  if (a->>'total')::int <> 2 or (a->>'authors')::int <> 2 then raise exception 'unexpected weekly total'; end if;
  a := public.v3_line_digest_sample('linked',now() - interval '30 days','alpha');
  if (a->>'total')::int <> 2 then raise exception 'unexpected selected sender total'; end if;
  if (select count(*) from public.v3_line_messages where room='other') <> 0 then raise exception 'unlinked room collected'; end if;
  perform public.v3_line_record('linked','3',null,now(),null);
  perform public.v3_line_record('linked','3','beta',now(),'Redelivery');
  if exists(select from public.v3_line_digest_people('linked',now() - interval '7 days') where author='beta') then raise exception 'unsend restored'; end if;
  update public.private_settings set value=jsonb_set(value::jsonb,'{enabled}','false')::text where key='SUPER351_LINE_DIGEST';
  perform public.v3_line_record('linked','5','alpha',now(),'Paused');
  if exists(select from public.v3_line_messages where message_id='5') then raise exception 'paused capture active'; end if;
  if has_table_privilege('authenticated','public.v3_line_messages','select')
    or has_function_privilege('authenticated','public.v3_line_digest_sample(text,timestamptz,text)','execute')
  then raise exception 'unexpected access to LINE content'; end if;
end $$;
rollback;
