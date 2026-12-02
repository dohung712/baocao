\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create role service_role;
create table public.jobs(id bigint primary key);
insert into public.jobs values(1);
create table public.private_settings(key text primary key,value text);
\ir ../../supabase/migrations/20261115001500_v2_super351.sql
do $$
declare a uuid; b uuid; c uuid;
begin
 a:=public.super_fanpage_claim(1,repeat('a',64),false);
 if a is null then raise exception 'claim failed'; end if;
 b:=public.super_fanpage_claim(1,repeat('a',64),false);
 if b is not null then raise exception 'duplicate claim'; end if;
 update public.super_fanpage_ai set status='error' where job_id=1;
 c:=public.super_fanpage_claim(1,repeat('a',64),true);
 if c is null or c=a then raise exception 'retry failed'; end if;
 if has_table_privilege('authenticated','public.super_fanpage_ai','select') or has_function_privilege('authenticated','public.super_fanpage_claim(bigint,text,boolean)','execute') then raise exception 'unexpected auth grants'; end if;
end $$;
