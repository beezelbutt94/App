\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email,email_confirmed_at) values
('00000000-0000-4000-8000-00000000d101','wallet-one@example.invalid',now()),
('00000000-0000-4000-8000-00000000d102','wallet-two@example.invalid',now());
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-00000000d101',true);
insert into public.loyalty_cards(chain_code,label,barcode_value,barcode_format) values('lidl','Моята карта','000123','CODE_128');
do $$ begin
 if (select count(*) from public.loyalty_cards)<>1 then raise exception 'own wallet not visible';end if;
 begin
  insert into public.loyalty_cards(owner_id,chain_code,label,barcode_value,barcode_format) values('00000000-0000-4000-8000-00000000d102','lidl','Чужда карта','000123','CODE_128');
  raise exception 'foreign insert accepted';
 exception when insufficient_privilege then null;end;
 begin perform id from public.device_pairings;raise exception 'pairing table leaked';exception when insufficient_privilege then null;end;
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-00000000d102',true);
do $$ begin
 if exists(select from public.loyalty_cards) then raise exception 'foreign wallet leaked';end if;
end;$$;
update public.loyalty_cards set barcode_value='attacker';
delete from public.loyalty_cards;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-00000000d101',true);
do $$ declare i int;begin
 if (select barcode_value from public.loyalty_cards limit 1)<>'000123' then raise exception 'foreign update/delete succeeded';end if;
 for i in 2..20 loop insert into public.loyalty_cards(chain_code,label,barcode_value,barcode_format) values('lidl','Карта '||i,'000123','CODE_128');end loop;
 begin insert into public.loyalty_cards(chain_code,label,barcode_value,barcode_format) values('lidl','Карта 21','000123','CODE_128');raise exception 'card quota bypassed';exception when check_violation then null;end;
end;$$;
reset role;
set local role anon;
do $$ begin
 begin perform id from public.loyalty_cards;raise exception 'anonymous wallet leaked';exception when insufficient_privilege then null;end;
 begin perform id from public.device_pairings;raise exception 'anonymous pairings leaked';exception when insufficient_privilege then null;end;
end;$$;
reset role;
set local role service_role;
insert into public.device_pairings(id,owner_id,token_hash,claim_hash,approved_at)values('00000000-0000-4000-8000-00000000d103','00000000-0000-4000-8000-00000000d101',repeat('a',64),repeat('b',64),now());
-- Same atomic filter as the public exchange: the replay must return zero rows.
do $$ declare n int;begin
 update public.device_pairings set consumed_at=now() where id='00000000-0000-4000-8000-00000000d103' and claim_hash=repeat('b',64) and approved_at is not null and consumed_at is null and expires_at>now();get diagnostics n=row_count;
 if n<>1 then raise exception 'initial exchange rejected';end if;
 update public.device_pairings set consumed_at=now() where id='00000000-0000-4000-8000-00000000d103' and claim_hash=repeat('b',64) and approved_at is not null and consumed_at is null and expires_at>now();get diagnostics n=row_count;
 if n<>0 then raise exception 'pairing replay accepted';end if;
end;$$;
reset role;
rollback;
select 'device pairing and cards: ok';
