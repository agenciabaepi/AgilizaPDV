-- Fase 1 do isolamento por empresa: login no servidor (api/auth) emite um token com role `authenticated`.
-- Para nada quebrar na troca, quem está logado recebe POR ENQUANTO o mesmo acesso que a chave anon tem hoje:
-- cada política que vale para `anon` ganha uma cópia para `authenticated` (tabelas em public e arquivos em storage).
-- As fases seguintes trocam essas cópias por regras por empresa (auth.jwt() ->> 'empresa_id') e cortam o acesso amplo.
--
-- Pode rodar mais de uma vez: só cria a cópia que ainda não existe. Para desfazer, veja o bloco no fim do arquivo.

do $$
declare
  p record;
  nome text;
  roles_sql text;
begin
  for p in
    select schemaname, tablename, policyname, permissive, cmd, qual, with_check
    from pg_policies
    where schemaname in ('public', 'storage')
      and 'anon' = any (roles)
      and not ('authenticated' = any (roles))
  loop
    nome := left(p.policyname, 40) || ' (logado ' || left(md5(p.policyname), 6) || ')';
    if exists (
      select 1 from pg_policies
      where schemaname = p.schemaname and tablename = p.tablename and policyname = nome
    ) then
      continue;
    end if;

    execute format(
      'create policy %I on %I.%I as %s for %s to authenticated%s%s',
      nome,
      p.schemaname,
      p.tablename,
      p.permissive,
      p.cmd,
      case when p.qual is not null then ' using (' || p.qual || ')' else '' end,
      case when p.with_check is not null then ' with check (' || p.with_check || ')' else '' end
    );
    raise notice 'criada: %.% → %', p.schemaname, p.tablename, nome;
  end loop;
end $$;

-- Conferência: políticas anon sem cópia para authenticated (deve voltar vazio).
select schemaname, tablename, policyname
from pg_policies
where schemaname in ('public', 'storage')
  and 'anon' = any (roles)
  and not ('authenticated' = any (roles))
  and not exists (
    select 1 from pg_policies c
    where c.schemaname = pg_policies.schemaname
      and c.tablename = pg_policies.tablename
      and c.policyname = left(pg_policies.policyname, 40) || ' (logado ' || left(md5(pg_policies.policyname), 6) || ')'
  );

-- Para desfazer (só se precisar voltar atrás):
-- do $$ declare p record; begin
--   for p in select schemaname, tablename, policyname from pg_policies
--            where schemaname in ('public','storage') and policyname like '% (logado %)'
--   loop execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename); end loop;
-- end $$;
