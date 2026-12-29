// Excluir um condomínio no painel super-admin.
// A exclusão mais cara do sistema: leva junto unidades, condôminos,
// reservas e todo o cadastro. O que se cobra aqui é que ela NUNCA diga
// que apagou sem ter apagado.
// Rodar:  node tests/condominio.test.js

const { carregar, lerFonte } = require('./extrair');

let ok = 0, falhas = 0;
function checa(descricao, obtido, esperado) {
  const igual = JSON.stringify(obtido) === JSON.stringify(esperado);
  if (igual) { ok++; console.log('  ✓ ' + descricao); }
  else { falhas++; console.log('  ✗ ' + descricao + '\n      esperado: ' + JSON.stringify(esperado) + '\n      obtido:   ' + JSON.stringify(obtido)); }
}
function bloco(titulo) { console.log('\n' + titulo); }

// ── Cenário ───────────────────────────────────────────────────────────
function montar(opts) {
  opts = opts || {};
  const avisos = [];     // toast
  const alertas = [];    // alert (fica na tela até ser fechado)
  const perguntas = [];  // confirm
  const excluidos = [];  // o que foi mandado apagar no banco
  const gravados = [];   // o que foi mandado gravar

  // 'cod' in opts, e nao opts.cod || ...: o caso do campo VAZIO e um dos
  // que se quer testar, e o || o transformava no caso normal.
  const els = {
    'saas-cod': { value: ('cod' in opts) ? opts.cod : 'JPED' },
    'saas-btn-excluir': { disabled: false }
  };
  const condominios = opts.condominios || { JPED: { nome: 'Jardim Portal do Éden' }, APVC: { nome: 'Village Castelo' } };

  // As contas de acesso que o banco devolveria para este condomínio.
  const contas = ('contas' in opts) ? opts.contas : [];

  const SB = {
    from: (tabela) => ({
      select: () => ({
        eq: async () => (opts.erroConsulta
          ? { error: { message: opts.erroConsulta } }
          : { data: contas, error: null })
      })
    })
  };

  const api = carregar(['saasExcluir'], {
    $: (id) => els[id] || null,
    /* window.SB vale, SB solto nao. No navegador os dois sao objetos
       diferentes ate o cliente ser criado, e o arquivo ja tem essa regra
       escrita em S(). A primeira versao deste teste passava os dois
       apontando para o mesmo stub -- e escondeu um TypeError que so
       apareceu quando a tela rodou de verdade no Chromium. */
    window: { SB: SB },
    SB: null,
    toast: (m) => avisos.push(String(m)),
    alert: (m) => alertas.push(String(m)),
    confirm: (m) => { perguntas.push(String(m)); return opts.confirma !== false; },
    getSaasCondominios: () => condominios,
    saasFecharForm: () => {},
    renderSaas: () => {},
    S: (k, v) => { gravados.push(k); return Promise.resolve({ ok: true }); },
    _excluirLinhaSB: async (k, cod) => {
      excluidos.push([k, cod]);
      return ('respostaDelete' in opts) ? opts.respostaDelete : { ok: true };
    }
  });

  return { api, els, avisos, alertas, perguntas, excluidos, gravados, condominios };
}

(async () => {

// ── A trava que já existia ────────────────────────────────────────────
bloco('O condominio principal continua intocavel');
{
  const t = montar({ cod: 'APVC' });
  await t.api.saasExcluir();
  checa('nao manda apagar', t.excluidos.length, 0);
  checa('e diz por que', /não pode ser excluído/.test(t.avisos.join(' ')), true);
}

bloco('Sem codigo escolhido nao faz nada');
{
  const t = montar({ cod: '' });
  await t.api.saasExcluir();
  checa('nao manda apagar', t.excluidos.length, 0);
  checa('e pede para escolher', /Escolha o condomínio/.test(t.avisos.join(' ')), true);
}

// ── O caso que falhava calado ─────────────────────────────────────────
bloco('Contas de acesso impedem, e a pessoa fica sabendo');
{
  /* usuarios.condominio_id aponta para condominios SEM cascade, e todo
     condominio nasce com a conta do administrador dele. Ou seja: este
     era o caso NORMAL, e era exatamente o que sumia no console. */
  const t = montar({ contas: [{ email: 'admin@eden.com.br', nivel: 'admin' }] });
  await t.api.saasExcluir();

  checa('nao manda apagar', t.excluidos.length, 0);
  checa('nao chega a perguntar', t.perguntas.length, 0);
  checa('nao mexe no cache', Object.keys(t.condominios).sort(), ['APVC', 'JPED']);

  const dito = t.alertas.join(' ');
  checa('avisa com alert, que fica na tela', t.alertas.length, 1);
  checa('diz quantas contas sao', /1 conta\(s\) de acesso/.test(dito), true);
  checa('e diz quais', /admin@eden\.com\.br/.test(dito), true);
  checa('mostra o nivel de cada uma', /\(admin\)/.test(dito), true);
  checa('e diz o que fazer', /Authentication → Users/.test(dito), true);
  /* Toast de 3 segundos some antes de alguem ler cinco e-mails. */
  checa('nao usa toast para isto', t.avisos.length, 0);
}

bloco('Muitas contas: lista as primeiras e conta o resto');
{
  const muitas = [];
  for (let i = 1; i <= 8; i++) muitas.push({ email: 'p' + i + '@eden.com.br', nivel: 'morador' });
  const t = montar({ contas: muitas });
  await t.api.saasExcluir();
  const dito = t.alertas.join(' ');
  checa('diz o total', /8 conta\(s\)/.test(dito), true);
  checa('mostra as cinco primeiras', /p5@eden/.test(dito), true);
  checa('nao despeja as oito', /p6@eden/.test(dito), false);
  checa('e diz quantas sobraram', /e mais 3/.test(dito), true);
}

bloco('Se nem da para conferir as contas, nao arrisca');
{
  const t = montar({ erroConsulta: 'JWT expired' });
  await t.api.saasExcluir();
  checa('nao manda apagar', t.excluidos.length, 0);
  checa('explica que nao conferiu', /não vou arriscar/.test(t.alertas.join(' ')), true);
  checa('e repassa o erro do servidor', /JWT expired/.test(t.alertas.join(' ')), true);
}

// ── O caminho que apaga ───────────────────────────────────────────────
bloco('Sem contas: pergunta antes, e so entao apaga');
{
  const t = montar({ contas: [] });
  await t.api.saasExcluir();

  checa('pergunta uma vez', t.perguntas.length, 1);
  /* A confirmacao tem de dizer o tamanho do estrago: quem le "Excluir o
     condominio JPED?" nao imagina que vao junto as reservas. */
  const pergunta = t.perguntas[0];
  checa('a pergunta cita as unidades', /unidades/.test(pergunta), true);
  checa('cita as reservas', /reservas/.test(pergunta), true);
  checa('e avisa que nao tem volta', /Não tem desfazer/.test(pergunta), true);

  checa('manda apagar a linha certa', t.excluidos, [['saas_condominios', 'JPED']]);
  checa('e so entao tira do cache', Object.keys(t.condominios), ['APVC']);
  checa('gravando o que sobrou', t.gravados, ['saas_condominios']);
}

bloco('Quem desiste na confirmacao nao perde nada');
{
  const t = montar({ contas: [], confirma: false });
  await t.api.saasExcluir();
  checa('nao apaga', t.excluidos.length, 0);
  checa('e o cache fica inteiro', Object.keys(t.condominios).sort(), ['APVC', 'JPED']);
}

// ── A recusa do servidor ──────────────────────────────────────────────
bloco('Recusa do banco nao vira sucesso na tela');
{
  /* O defeito original: o DELETE ia sem await e o erro so chegava ao
     console. O condominio sumia da tela, o banco recusava calado, e ele
     voltava no recarregamento seguinte. */
  const t = montar({ contas: [], respostaDelete: { ok: false, erro: 'violates foreign key constraint' } });
  await t.api.saasExcluir();

  checa('diz que NAO foi excluido', /NÃO foi excluído/.test(t.alertas.join(' ')), true);
  checa('e repassa a razao do servidor', /foreign key/.test(t.alertas.join(' ')), true);
  /* O ponto central: a tela nao pode divergir do banco. */
  checa('o condominio continua no cache', Object.keys(t.condominios).sort(), ['APVC', 'JPED']);
  checa('e nada foi gravado por cima', t.gravados.length, 0);
}

bloco('Recusa sem mensagem tambem e recusa');
{
  const t = montar({ contas: [], respostaDelete: { ok: false } });
  await t.api.saasExcluir();
  checa('ainda assim avisa', /NÃO foi excluído/.test(t.alertas.join(' ')), true);
  checa('o cache fica intacto', Object.keys(t.condominios).sort(), ['APVC', 'JPED']);
}

// ── O que não cai junto ───────────────────────────────────────────────
bloco('Depois de apagar, diz o que ficou para tras');
{
  const t = montar({ contas: [] });
  await t.api.saasExcluir();
  const dito = t.alertas.join(' ');
  checa('confirma a exclusao', /Condomínio JPED excluído/.test(dito), true);
  checa('lista o que saiu junto', /reservas/.test(dito), true);
  /* Storage e solicitacoes nao tem chave estrangeira: nada os leva
     junto, e quem acabou de excluir e a unica pessoa que ainda sabe que
     eles existiam. */
  checa('e aponta o Storage', /privado\/JPED\//.test(dito), true);
  checa('e as solicitacoes pendentes', /solicitações pendentes/.test(dito), true);
}

// ── O botão enquanto roda ─────────────────────────────────────────────
bloco('O botao volta a funcionar em todos os caminhos');
{
  for (const [nome, opts] of [
    ['apagou',            { contas: [] }],
    ['bloqueado',         { contas: [{ email: 'a@b.c', nivel: 'admin' }] }],
    ['servidor recusou',  { contas: [], respostaDelete: { ok: false, erro: 'x' } }],
    ['desistiu',          { contas: [], confirma: false }],
    ['erro na consulta',  { erroConsulta: 'boom' }]
  ]) {
    const t = montar(opts);
    await t.api.saasExcluir();
    checa('destravado apos ' + nome, t.els['saas-btn-excluir'].disabled, false);
  }
}

// ── O que o arquivo precisa ter ───────────────────────────────────────
bloco('O arquivo nao volta ao padrao antigo');
{
  const src = lerFonte();
  const corpo = src.slice(src.indexOf('async function saasExcluir('));
  const fim = corpo.indexOf('\n}\n');
  const fn = corpo.slice(0, fim);

  checa('a funcao e async', /^async function saasExcluir\(\)/.test(fn), true);
  /* O defeito era literalmente a falta deste await. */
  checa('o delete e esperado', /await _excluirLinhaSB\('saas_condominios', cod\)/.test(fn), true);
  checa('e o resultado e olhado', /res\.ok === false/.test(fn), true);
  checa('o cache so muda depois do delete',
    fn.indexOf('_excluirLinhaSB') < fn.indexOf('delete cs[cod]'), true);
}

console.log('\n' + '-'.repeat(50));
if (falhas) { console.error('FALHARAM ' + falhas + ' DE ' + (ok + falhas)); process.exit(1); }
console.log('TODOS OS TESTES PASSARAM (' + ok + ')');
console.log('-'.repeat(50));

})();
