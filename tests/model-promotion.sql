do $check$ -- # Run the promotion checks in an isolated block.
declare -- # Define short-lived test values.
 o uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); -- # Generate an owner and a disposable server.
 m jsonb:=jsonb_build_object('version','fixture-'||gen_random_uuid()); -- # Use a unique version for this authorization test.
 r jsonb; -- # Hold the policy returned by the control function.
begin -- # Open a subtransaction so all test writes can be undone.
 insert into auth.users(id) values(o); -- # Create the temporary owner.
 insert into public.igso_servers(id,owner_id,name,loader,minecraft_version,agent_key_hash) -- # Set the required server fields.
 values(s,o,'Promotion test','Forge','1.20.1',repeat('a',64)); -- # Use a disposable server with no live connector.
 r:=public.igso_control_step(s,o,null,'candidate',m); -- # Submit the candidate without selecting it.
 if r#>>'{policy,model}' is not null then raise exception 'Unexpected promotion';end if; -- # Confirm the baseline remains active.
 begin -- # Isolate the expected access error.
  perform public.igso_control_step(s,gen_random_uuid(),null,'promote',m); -- # Attempt selection as a different user.
  raise exception 'Observer promoted a model'; -- # Fail if the operation was allowed.
 exception when others then if sqlerrm<>'Owner required' then raise;end if;end; -- # Accept only the expected denial.
 begin -- # Test a decision based on a stale report.
  perform public.igso_control_step(s,o,null,'promote','{"version":"obsolete"}'); -- # Send a different version as the owner.
  raise exception 'Wrong version accepted'; -- # Reject silent substitution.
 exception when others then if sqlerrm<>'Candidate changed' then raise;end if;end; -- # Propagate any unrelated database error.
 r:=public.igso_control_step(s,o,null,'promote',m); -- # Select the reviewed candidate as its owner.
 if r#>'{policy,model}' is distinct from m then raise exception 'Promotion failed';end if; -- # Verify exact model identity.
 r:=public.igso_control_step(s,o,null,'baseline','{}'); -- # Switch back to the trend calculation.
 if r#>>'{policy,model}' is not null then raise exception 'Rollback failed';end if; -- # Confirm the selected model was cleared.
 raise exception using errcode='ZX001'; -- # Undo all fixture writes including the user.
exception when sqlstate 'ZX001' then null; -- # Swallow only the deliberate rollback.
end $check$; -- # Finish the test with no persistent data.
