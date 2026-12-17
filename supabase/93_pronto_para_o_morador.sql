-- ============================================================================
-- 93 — ESTÁ PRONTO PARA MANDAR O LINK AOS MORADORES? (só leitura)
--
-- Rode no SQL Editor do Supabase (projeto do AdminPro) e me mande o resultado.
--
-- Responde o que só o banco sabe. O resto (o que a tela mostra, o caminho da
-- reserva, a privacidade entre vizinhos) já foi conferido no navegador.
--
-- É UMA consulta só: o SQL Editor mostra apenas o resultado do ÚLTIMO comando.
-- Não há insert, update, delete nem alter.
-- ============================================================================

with conf as (

  -- 1) O morador consegue ESCOLHER a unidade dele no cadastro?
  --    A tela lê unidades_publicas. Sem unidades, ele trava na primeira tela.
  select 1 as ord, '1. unidades cadastradas' as item,
         coalesce((select count(*)::text || ' unidade(s)'
                     from public.unidades where condominio_id='APVC'), '0') as resultado

  union all
  -- 2) Confirmação de e-mail: o ponto que mais derruba um envio em massa.
  --    O cadastro cria a conta por signUp. Se o projeto exige confirmação por
  --    e-mail, cada morador só entra depois de clicar no link que chega na
  --    caixa dele -- e o SMTP embutido do Supabase manda pouquíssimos e-mails
  --    por hora. Mandando o link para o condomínio inteiro de uma vez, a
  --    maioria é aprovada e mesmo assim não consegue entrar.
  select 2, '2. contas sem e-mail confirmado',
         coalesce((select count(*) filter (where email_confirmed_at is null)::text
                        || ' de ' || count(*)::text || ' conta(s)'
                     from auth.users), 'nao consegui ler auth.users')

  union all
  -- 3) Solicitações esperando você aprovar. Fila parada = morador esperando.
  select 3, '3. cadastros aguardando aprovacao',
         coalesce((select count(*)::text from public.solicitacoes
                    where condominio_id='APVC' and status='pendente'), '0')

  union all
  -- 4) Quantos moradores já entram hoje.
  select 4, '4. usuarios ativos por nivel',
         coalesce((select string_agg(nivel || ': ' || n, ', ' order by nivel)
                     from (select coalesce(nivel,'(sem nivel)') as nivel, count(*)::text as n
                             from public.usuarios
                            where condominio_id='APVC' and status='ativo'
                            group by 1) x), '(nenhum)')

  union all
  -- 5) Quais telas o morador vê. Vazio = TODAS as telas de morador liberadas,
  --    inclusive as que você talvez não use (Encomendas, Comunicação...).
  --    Tela vazia na primeira visita é o que faz o morador não voltar.
  select 5, '5. telas escondidas do morador',
         coalesce((select string_agg(t.chave, ', ' order by t.chave)
                     from public.modulo_dados md,
                          jsonb_each_text(coalesce(md.valor,'{}'::jsonb)) as t(chave, valor)
                    where md.condominio_id='APVC' and md.modulo='modulos_morador'
                      and t.valor='false'),
                  'NENHUMA — o morador ve todas as telas de morador')

  union all
  -- 6) Espaços cadastrados. Sem espaço, Reservas abre sem nada para reservar.
  select 6, '6. espacos para reserva',
         coalesce((select jsonb_array_length(valor->'espacos')::text || ' espaco(s)'
                     from public.modulo_dados
                    where condominio_id='APVC' and modulo='cfg_reservas'
                      and jsonb_typeof(valor->'espacos')='array'),
                  'NENHUM — a tela de Reservas abre sem nada para reservar')

  union all
  /* 7) Quais espaços exigem aprovação da administração.

     A regra é POR ESPAÇO, não global: cada um tem a sua chave
     disp_<espaco>_confmodo, com 'sempre', 'taxa' ou 'nunca' (e a chave
     antiga disp_<espaco>_confirmar como reserva). A primeira versão desta
     conferência procurava uma chave global 'exige_aprovacao', que o código
     não usa -- e, não achando, respondia "não exige" por AUSÊNCIA. Numero
     que responde por ausencia e pior do que numero nenhum.

     A chave do espaço é o nome em minúsculas com tudo que não for letra ou
     número virando '_'. Acento NÃO é removido, vira '_' também: "Salão de
     festas" -> "sal_o_de_festas". É exatamente o que o aplicativo faz. */
  select 7, '7. espacos que exigem aprovacao',
         coalesce((
           select string_agg(x.nome || ' (' || x.modo || ')', ', ' order by x.nome)
             from (
               select e.nome,
                      coalesce(
                        nullif(c.valor->>('disp_' || regexp_replace(lower(e.nome),'[^a-z0-9]','_','g') || '_confmodo'), ''),
                        case when (c.valor->>('disp_' || regexp_replace(lower(e.nome),'[^a-z0-9]','_','g') || '_confirmar')) = 'true'
                             then 'sempre' else 'nunca' end
                      ) as modo
                 from public.modulo_dados c,
                      jsonb_array_elements_text(c.valor->'espacos') as e(nome)
                where c.condominio_id='APVC' and c.modulo='cfg_reservas'
                  and jsonb_typeof(c.valor->'espacos')='array'
             ) x
            where x.modo <> 'nunca'
         ), 'NENHUM — toda reserva de morador entra CONFIRMADA direto')

  union all
  -- 8) Conteúdo nas telas que o morador vê junto com Reservas.
  select 8, '8. comunicados publicados',
         coalesce((select jsonb_array_length(valor)::text
                     from public.modulo_dados
                    where condominio_id='APVC' and modulo='comun'
                      and jsonb_typeof(valor)='array'), '0')
)
select item, resultado from conf order by ord;
