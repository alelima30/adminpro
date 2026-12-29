// Alterar o telefone de uma pessoa direto no painel da unidade,
// sem passar por uma reserva.
// Rodar:  node tests/telefone.test.js

const { carregar, lerFonte } = require('./extrair');

let ok = 0, falhas = 0;
function checa(descricao, obtido, esperado) {
  const igual = JSON.stringify(obtido) === JSON.stringify(esperado);
  if (igual) { ok++; console.log('  ✓ ' + descricao); }
  else { falhas++; console.log('  ✗ ' + descricao + '\n      esperado: ' + JSON.stringify(esperado) + '\n      obtido:   ' + JSON.stringify(obtido)); }
}
function bloco(titulo) { console.log('\n' + titulo); }

// ── Cenário ───────────────────────────────────────────────────────────
// Um DOM de mentira, só com o que estas funções tocam.
function montar(opts) {
  opts = opts || {};
  const avisos = [];
  const gravacoes = [];
  const els = {
    'mres-gerir-lista': { innerHTML: '' },
    'mres-lote': { value: 'M05' },
    'mres-tel': { value: '' },
    'mres-pessoa-sel': { value: '' }
  };
  const campo = {
    value: '', disabled: false, focus() {}, setSelectionRange() {},
    parentNode: { querySelectorAll: () => [] }
  };

  const pessoas = opts.pessoas || [
    { nome: 'DOUGLAS DIAS DE MORAIS', tel: '11968621198', cod: 'C1', dep: -1, papel: 'proprietario' },
    { nome: 'ALINE DE BRITO GUILGER', tel: '', cod: 'C1', dep: 0, papel: 'dependente', titular: 'DOUGLAS DIAS DE MORAIS' },
    { nome: 'CONTA SEM FICHA', tel: '11999998888', papel: 'app', temConta: true, usuarioId: 'u9' }
  ];

  const win = { _mresPessoas: pessoas };
  // Late binding: no app, _mresRecarregarPessoas redesenha a lista. Sem
  // isso o teste nunca veria o campo fechar depois de gravar.
  const ref = {};

  const api = carregar(
    ['mresRenderGerir', 'mresTelEditar', 'mresTelCancelar', 'mresTelGravar',
     '_mresGerirRotulo', '_validarWhats', 'escHtml', 'escU'],
    {
      _mresTelEdit: -1,
      window: win,
      $: (id) => (id === 'mres-tel-edit' ? (campoVisivel() ? campo : null) : (els[id] || null)),
      toast: (m) => avisos.push(String(m)),
      mresPodeGerirPessoas: () => (opts.pode !== false),
      mresTelMudou: () => {},
      _mresRecarregarPessoas: () => { if (ref.api) ref.api.mresRenderGerir(); },
      mresSalvarTelNoCadastro: async (pedido) => {
        gravacoes.push(pedido);
        return ('resposta' in opts) ? opts.resposta : ' Telefone de ' + pedido.nome + ' atualizado no cadastro.';
      }
    }
  );

  // O campo só existe no DOM enquanto a linha está em edição.
  function campoVisivel() { return /id="mres-tel-edit"/.test(els['mres-gerir-lista'].innerHTML); }

  ref.api = api;
  return { api, els, campo, avisos, gravacoes, pessoas, html: () => els['mres-gerir-lista'].innerHTML };
}

(async () => {

// ── O botão ───────────────────────────────────────────────────────────
bloco('O botao aparece para quem tem ficha');
{
  const t = montar(); t.api.mresRenderGerir();
  const linhas = t.html().split('Alterar telefone').length - 1;
  checa('uma vez para o titular e uma para o dependente', linhas, 2);

  /* A conta do app sem ficha guarda o telefone noutra tabela, com outra
     permissao. Botao ali prometeria o que nao cumpre. */
  const trecho = t.html().slice(t.html().indexOf('CONTA SEM FICHA'));
  checa('nao aparece para conta do app sem ficha', /Alterar telefone/.test(trecho), false);
  checa('mas o bloquear acesso continua la', /Bloquear acesso/.test(trecho), true);

  // As acoes antigas nao podem ter sumido: o botao novo foi somado, nao posto no lugar.
  checa('tirar da unidade continua', /Tirar da unidade/.test(t.html()), true);
  checa('excluir do cadastro continua', /Excluir do cadastro/.test(t.html()), true);
  checa('excluir dependente continua', /Excluir dependente/.test(t.html()), true);
}

// ── A linha em edição ─────────────────────────────────────────────────
bloco('Abrir a edicao troca as acoes pelo campo');
{
  const t = montar(); t.api.mresRenderGerir(); t.api.mresTelEditar(0);
  checa('o campo aparece', /id="mres-tel-edit"/.test(t.html()), true);
  checa('ja vem com o numero de hoje', /value="11968621198"/.test(t.html()), true);
  checa('tem Salvar e Cancelar', /Salvar<\/button>/.test(t.html()) && /Cancelar<\/button>/.test(t.html()), true);

  /* Nenhum "excluir" ao lado de um campo aberto: o clique errado ali custa
     caro, e quem veio corrigir um numero nao esta de olho no vizinho. */
  const linha = t.html().slice(0, t.html().indexOf('ALINE'));
  checa('sem excluir ao lado do campo', /Excluir do cadastro/.test(linha), false);

  // As outras linhas seguem normais.
  checa('a outra linha continua inteira', /Excluir dependente/.test(t.html()), true);

  t.api.mresTelCancelar();
  checa('cancelar fecha o campo', /id="mres-tel-edit"/.test(t.html()), false);
  checa('e devolve as acoes', /Excluir do cadastro/.test(t.html()), true);
}

bloco('Quem nao pode gravar nao abre o campo');
{
  const t = montar({ pode: false }); t.api.mresRenderGerir(); t.api.mresTelEditar(0);
  checa('o campo nao abre', /id="mres-tel-edit"/.test(t.html()), false);
  checa('e diz por que', /perfil não pode alterar/.test(t.avisos.join(' ')), true);
}

// ── Gravar ────────────────────────────────────────────────────────────
bloco('Gravar: valida antes de tocar no cadastro');
{
  const t = montar(); t.api.mresRenderGerir(); t.api.mresTelEditar(0);

  t.campo.value = '1196862';                       // curto demais
  await t.api.mresTelGravar(0);
  checa('numero torto nao grava', t.gravacoes.length, 0);
  checa('e explica o que falta', /11 dígitos/.test(t.avisos.join(' ')), true);

  /* Numero sem o 9 do celular nao da erro na hora: reaparece semanas
     depois como lembrete que nunca chegou. */
  t.campo.value = '1186862119';
  await t.api.mresTelGravar(0);
  checa('sem o 9 tambem nao grava', t.gravacoes.length, 0);

  t.campo.value = '11988887777';
  await t.api.mresTelGravar(0);
  checa('numero bom grava', t.gravacoes.length, 1);
  checa('na ficha certa, com o novo numero',
    t.gravacoes[0], { cod: 'C1', dep: -1, novo: '11988887777', nome: 'DOUGLAS DIAS DE MORAIS' });
  checa('e avisa', /atualizado no cadastro/.test(t.avisos.join(' ')), true);
  checa('o campo fecha depois de gravar', /id="mres-tel-edit"/.test(t.html()), false);
}

bloco('Dependente grava na posicao dele, nao na do titular');
{
  const t = montar(); t.api.mresRenderGerir(); t.api.mresTelEditar(1);
  t.campo.value = '11977776666';
  await t.api.mresTelGravar(1);
  checa('dep vai junto', t.gravacoes[0], { cod: 'C1', dep: 0, novo: '11977776666', nome: 'ALINE DE BRITO GUILGER' });
}

bloco('Numero igual ao que ja esta nao vai ao servidor');
{
  const t = montar(); t.api.mresRenderGerir(); t.api.mresTelEditar(0);
  t.campo.value = '11968621198';
  await t.api.mresTelGravar(0);
  checa('nada gravado', t.gravacoes.length, 0);
  checa('e o campo so fecha', /id="mres-tel-edit"/.test(t.html()), false);
  checa('sem aviso de sucesso falso', t.avisos.length, 0);
}

// ── O que o servidor respondeu ────────────────────────────────────────
bloco('Recusa do servidor nao vira sucesso na tela');
{
  const t = montar({ resposta: ' ⚠️ O telefone NÃO foi salvo no cadastro de X: permissão negada.' });
  t.api.mresRenderGerir(); t.api.mresTelEditar(0);
  t.campo.value = '11988887777';
  await t.api.mresTelGravar(0);
  const dito = t.avisos.join(' ');
  checa('diz que nao salvou', /NÃO foi salvo/.test(dito), true);
  checa('e nao diz que atualizou', /✓ Telefone/.test(dito), false);
}

bloco('Ficha nao encontrada tambem nao vira sucesso');
{
  /* mresSalvarTelNoCadastro devolve string VAZIA quando nao acha a ficha e
     nada grava. Sem um ramo proprio, o caminho de sucesso engolia o caso e
     anunciava uma gravacao que nao houve. */
  const t = montar({ resposta: '' });
  t.api.mresRenderGerir(); t.api.mresTelEditar(0);
  t.campo.value = '11988887777';
  await t.api.mresTelGravar(0);
  const dito = t.avisos.join(' ');
  checa('avisa que nao achou a ficha', /Não encontrei a ficha/.test(dito), true);
  checa('e nao diz que atualizou', /✓ Telefone/.test(dito), false);
}

// ── O campo da reserva acompanha ──────────────────────────────────────
bloco('A reserva aberta nao fica com o numero velho');
{
  const t = montar();
  t.els['mres-pessoa-sel'].value = '0';          // o titular esta selecionado
  t.els['mres-tel'].value = '11968621198';
  t.api.mresRenderGerir(); t.api.mresTelEditar(0);
  t.campo.value = '11988887777';
  await t.api.mresTelGravar(0);
  /* Sem isto, a correcao era decorativa: a proxima reserva sairia com o
     numero antigo, que estava parado no campo da tela. */
  checa('o campo da reserva acompanha', t.els['mres-tel'].value, '11988887777');
}

bloco('Mas nao mexe no campo se a pessoa corrigida for outra');
{
  const t = montar();
  t.els['mres-pessoa-sel'].value = '1';          // o dependente esta selecionado
  t.els['mres-tel'].value = '11911112222';
  t.api.mresRenderGerir(); t.api.mresTelEditar(0);   // corrige o titular
  t.campo.value = '11988887777';
  await t.api.mresTelGravar(0);
  checa('o campo fica como estava', t.els['mres-tel'].value, '11911112222');
}

// ── Texto digitado ────────────────────────────────────────────────────
bloco('Nome e telefone digitados saem escapados');
{
  const t = montar({ pessoas: [{ nome: '<script>x</script>', tel: '" onfocus="alert(1)', cod: 'C9', dep: -1, papel: 'morador' }] });
  t.api.mresRenderGerir(); t.api.mresTelEditar(0);
  checa('o nome nao sai cru', /<script>/.test(t.html()), false);
  checa('o nome sai escapado', /&lt;script&gt;/.test(t.html()), true);
  /* O telefone vai dentro de um atributo value="...": aspas sem escapar
     fechariam o atributo e o "onfocus" viraria atributo de verdade.
     Escapado, ele continua no HTML -- mas como TEXTO dentro do value, que
     e o ponto. Por isso o teste cobra a forma inteira, e nao a ausencia da
     palavra: procurar so por "onfocus" acusaria um problema que nao ha. */
  checa('a aspa vira entidade e o atributo nao fecha',
    /value="&quot; onfocus=&quot;alert\(1\)"/.test(t.html()), true);
  checa('nao sobrou aspa crua abrindo outro atributo',
    /value="" onfocus=/.test(t.html()), false);
}

// ── O telefone à vista ────────────────────────────────────────────────
bloco('A linha mostra o telefone de hoje');
{
  const t = montar(); t.api.mresRenderGerir();
  const h = t.html();
  checa('o numero do titular aparece na linha', /11968621198/.test(h), true);
  /* Quem abre este painel costuma estar conferindo o telefone, com a
     pessoa na frente. Ficha sem numero tem de saltar aos olhos, nao se
     descobrir clicando nome por nome. */
  checa('ficha sem numero diz isso', /sem telefone/.test(h), true);
  const linhaDep = h.slice(h.indexOf('ALINE'), h.indexOf('CONTA SEM FICHA'));
  checa('e e o dependente que esta sem', /sem telefone/.test(linhaDep), true);
}

// ── O que o arquivo precisa ter ───────────────────────────────────────
bloco('A gravacao e uma so, nao duas');
{
  const src = lerFonte();
  /* A escrita (titular ou dependente, com desfazer) ja existia e e usada
     pela caixinha da reserva. Uma copia aqui seria uma segunda regra para
     manter em dia -- e as duas divergem no primeiro conserto. */
  checa('reaproveita mresSalvarTelNoCadastro',
    /var msg = await mresSalvarTelNoCadastro\(\{ cod:p\.cod, dep:p\.dep, novo:novo, nome:p\.nome\|\|'' \}\)/.test(src), true);
  checa('e nao escreve em condominos por fora',
    /mresTelGravar[\s\S]{0,1600}?S\('condominos'/.test(src), false);
  checa('o painel reaberto nasce fechado',
    /_mresTelEdit = -1;\n  mresRenderGerir\(\);/.test(src), true);
}

console.log('\n' + '-'.repeat(50));
if (falhas) { console.error('FALHARAM ' + falhas + ' DE ' + (ok + falhas)); process.exit(1); }
console.log('TODOS OS TESTES PASSARAM (' + ok + ')');
console.log('-'.repeat(50));

})();
