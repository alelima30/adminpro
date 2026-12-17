-- ============================================================================
-- 14 — MORADOR SÓ RESERVA PARA O PRÓPRIO LOTE
--
-- Rode este arquivo INTEIRO no SQL Editor do Supabase. Pode rodar de novo
-- sem estragar nada.
--
-- O QUE MUDA
--   Morador      : ao CRIAR reserva, a unidade tem de ser a dele.
--   Portaria,
--   admin, gestor,
--   super-admin  : sem restrição, continuam reservando para qualquer lote.
--
-- POR QUE
--   A trava de "só o seu lote" existia apenas na TELA: o campo de unidade
--   aparece travado e já preenchido. Mas a regra do banco só conferia o
--   condomínio, então uma chamada direta à API criava reserva em nome de
--   outro lote. Num condomínio com limite de reservas por unidade, isso fura
--   o limite -- e o vizinho descobre que "reservou" o salão sem ter pedido.
--
--   O 07 já impede o morador de EDITAR uma reserva. Faltava a criação.
-- ============================================================================

create or replace function public.reservas_confere_unidade()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  meu_nivel text;
  minha_uni text;
begin
  select nivel, unidade into meu_nivel, minha_uni
    from public.usuarios
   where id = auth.uid();

  /* Sem linha em usuarios: é a service_role (as Edge Functions) ou uma
     importação. Não é um morador logado, e barrar aqui derrubaria rotina
     que não tem nada a ver com esta regra. */
  if meu_nivel is null then
    return new;
  end if;

  /* A portaria entra junto com a administração, e isto é deliberado: é o
     supervisor quem faz a maior parte das reservas hoje, para qualquer
     unidade. O gatilho do 07 trata supervisor como morador na EDIÇÃO; não
     repetimos isso aqui, senão a portaria parava de trabalhar no mesmo
     instante em que este arquivo rodasse. */
  if is_super() or meu_nivel in ('admin', 'gestor', 'supervisor') then
    return new;
  end if;

  /* Morador sem unidade registrada: não há com o que comparar. Deixa passar.
     Bloquear trancaria, de uma vez, todo morador antigo cujo cadastro ficou
     sem a unidade -- um estrago bem maior do que o furo que estamos
     fechando. Ele não consegue se colocar nesse estado de proposito: a
     própria ficha dele só é alterada por admin ou gestor. */
  if coalesce(trim(minha_uni), '') = '' then
    return new;
  end if;

  if upper(trim(coalesce(new.unidade, ''))) <> upper(trim(minha_uni)) then
    raise exception 'Voce so pode reservar para a sua unidade (%).', minha_uni;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_reservas_confere_unidade on public.reservas;
create trigger trg_reservas_confere_unidade
  before insert on public.reservas
  for each row execute function public.reservas_confere_unidade();

-- ---------------------------------------------------------------------------
-- CONFERENCIA
-- ---------------------------------------------------------------------------
select tgname as gatilho,
       case tgenabled when 'O' then 'ligado' else tgenabled::text end as situacao
  from pg_trigger
 where tgrelid = 'public.reservas'::regclass
   and not tgisinternal
 order by tgname;
