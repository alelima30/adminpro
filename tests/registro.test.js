// Quem lançou a reserva no sistema, e quando — na tela, no CSV e no papel.
// Rodar:  node tests/registro.test.js

const { carregar, lerFonte } = require('./extrair');

let ok = 0, falhas = 0;
function checa(descricao, obtido, esperado) {
  const igual = JSON.stringify(obtido) === JSON.stringify(esperado);
  if (igual) { ok++; console.log('  ✓ ' + descricao); }
  else { falhas++; console.log('  ✗ ' + descricao + '\n      esperado: ' + JSON.stringify(esperado) + '\n      obtido:   ' + JSON.stringify(obtido)); }
}
function bloco(titulo, fn) { console.log('\n' + titulo); fn(); }

// _RES_PAPEL e escHtml são de topo do arquivo: o extrator pega funções, não
// constantes, então entram como stub — com o MESMO conteúdo que está no app.
const _RES_PAPEL = { admin: 'Administrador', gestor: 'Gestor', supervisor: 'Supervisor', morador: 'Morador' };
const escHtml = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const api = carregar(
  ['resRegistroNome', 'resRegistroPapel', 'resRegistroQuando', 'resRegistroResumo', '_relCelRegistro', '_fmtDataHoraBR'],
  { _RES_PAPEL, escHtml }
);

// Uma reserva como ela sai do banco (_resRowToApp).
const reserva = (extra) => Object.assign({
  id: 1, nome: 'Mabel Souza', lote: 'J-11', espaco: 'Salão de festas',
  data: '2026-12-25', horario: '14:00–18:00', status: 'confirmada',
  registradoPor: '', registradoNivel: '', criadoEm: ''
}, extra || {});

// ── Os três dados, separados ──────────────────────────────────────────
bloco('Nome, perfil e carimbo saem separados', () => {
  const r = reserva({ registradoPor: 'Ana Paula', registradoNivel: 'admin', criadoEm: '2026-12-18T17:32:00Z' });

  checa('o nome de quem lançou', api.resRegistroNome(r), 'Ana Paula');
  checa('o perfil por extenso', api.resRegistroPapel(r), 'Administrador');
  checa('supervisor tem nome próprio', api.resRegistroPapel(reserva({ registradoNivel: 'supervisor' })), 'Supervisor');
  checa('gestor também', api.resRegistroPapel(reserva({ registradoNivel: 'gestor' })), 'Gestor');

  /* Nível que não existe mais (cargo renomeado, dado antigo) não pode virar
     "undefined" dentro do relatório impresso. */
  checa('nivel desconhecido nao vira undefined', api.resRegistroPapel(reserva({ registradoNivel: 'diretor' })), '');
  checa('sem reserva nenhuma, nao explode', api.resRegistroNome(null), '');
  checa('idem para o perfil', api.resRegistroPapel(null), '');
  checa('idem para o carimbo', api.resRegistroQuando(null), '');
});

// ── A linha única ─────────────────────────────────────────────────────
bloco('O resumo junta nome e perfil', () => {
  checa('admin',
    api.resRegistroResumo(reserva({ registradoPor: 'Ana Paula', registradoNivel: 'admin' })),
    'Ana Paula (Administrador)');

  /* No CARTÃO da tela o morador que reserva sozinho vira "Registrada pelo
     próprio morador", porque o nome dele já está logo acima. No relatório
     não: são cem linhas, e cada uma precisa dizer o nome. */
  checa('o morador aparece pelo nome, nao como "o proprio morador"',
    api.resRegistroResumo(reserva({ registradoPor: 'Mabel Souza', registradoNivel: 'morador' })),
    'Mabel Souza (Morador)');

  checa('nome sem perfil conhecido fica so o nome',
    api.resRegistroResumo(reserva({ registradoPor: 'Mabel Souza', registradoNivel: '' })),
    'Mabel Souza');

  /* A regra que mais importa: reserva anterior a este registro não ganha
     autor inventado. Preencher com o usuário atual seria transformar quem
     imprime o relatório em quem fez a reserva. */
  checa('reserva antiga nao ganha autor', api.resRegistroResumo(reserva()), '');
  checa('nem quando o nome e so espaco em branco',
    api.resRegistroResumo(reserva({ registradoPor: '   ', registradoNivel: 'admin' })), '');
});

// ── A célula do relatório ─────────────────────────────────────────────
bloco('A celula mostra quem em cima e quando embaixo', () => {
  const cel = (r, naTela) => api._relCelRegistro(r, naTela);

  const completa = cel(reserva({ registradoPor: 'Ana Paula', registradoNivel: 'admin', criadoEm: '2026-12-18T17:32:00Z' }));
  checa('traz o nome e o perfil', /Ana Paula \(Administrador\)/.test(completa), true);
  checa('e a data e hora em seguida', /\d{2}\/\d{2}\/\d{4}/.test(completa), true);
  checa('separados por quebra de linha', /<br>/.test(completa), true);

  /* O carimbo do servidor existe para TODA reserva, inclusive as antigas.
     Mostrar só um traço esconderia a data que o sistema tem. */
  const semAutor = cel(reserva({ criadoEm: '2026-11-03T12:00:00Z' }));
  checa('sem autor, diz que nao foi registrado', /autor não registrado/.test(semAutor), true);
  checa('mas ainda mostra a data que existe', /\d{2}\/\d{2}\/\d{4}/.test(semAutor), true);

  checa('sem nada, um traco', cel(reserva()), '—');

  /* Nome é campo digitado. Sem escapar, um nome com < > desmonta a folha. */
  const bravo = cel(reserva({ registradoPor: '<script>x</script>', registradoNivel: 'admin' }));
  checa('nome com marcacao sai escapado', /&lt;script&gt;/.test(bravo), true);
  checa('e nao sai cru', /<script>/.test(bravo), false);

  /* Na tela usa a cor do tema; no papel, a classe .qd em cinza. Papel não
     enxerga var(--text-3): sairia preto, sem hierarquia nenhuma. */
  checa('na tela, cor do tema', /var\(--text-3\)/.test(cel(reserva({ criadoEm: '2026-11-03T12:00:00Z' }), true)), true);
  checa('no papel, a classe .qd', /class="qd"/.test(semAutor), true);
});

// ── O que o arquivo precisa ter ───────────────────────────────────────
bloco('As tres saidas carregam o registro', () => {
  const src = lerFonte();

  // CSV: colunas separadas, no fim, para não quebrar planilha já montada.
  checa('o CSV ganhou as tres colunas',
    /'Registrado por','Perfil','Registrado em'/.test(src), true);
  checa('e elas sao as ultimas',
    /'Observacao',\s*\n?\s*'Registrado por'/.test(src), true);
  checa('o CSV preenche as tres',
    /resRegistroNome\(r\), resRegistroPapel\(r\), resRegistroQuando\(r\)/.test(src), true);

  // Relatório impresso e tabela da tela.
  checa('o relatorio impresso tem a coluna',
    /<th>Pgto<\/th><th>Registrado por<\/th><th>Termo<\/th>/.test(src), true);
  checa('a tabela da tela tambem',
    /Pgto<\/th><th style="padding:8px">Registrado por<\/th>/.test(src), true);

  // Comprovante.
  checa('o comprovante diz quem registrou',
    /lin\('Registrada por', resRegistroResumo\(r\)\)/.test(src), true);
  checa('e quando',
    /lin\('Registrada em', resRegistroQuando\(r\)\)/.test(src), true);

  /* O comprovante montava os campos sem escapar — era a única das três
     tabelas da tela nessa situação. */
  checa('o comprovante escapa o que foi digitado',
    /function lin\(rot,val\)\{ return '<div class="lin"><span>'\+rot\+'<\/span><b>'\+\(escHtml\(val\|\|''\)\|\|'—'\)/.test(src), true);

  /* Dez colunas em pé espremem os nomes. Só o relatório vira paisagem; o
     comprovante é meia folha e continua retrato. */
  checa('o relatorio imprime deitado',
    /_abrirImpressao\('Relatório de Reservas', corpo, true\)/.test(src), true);
  checa('o comprovante nao',
    /_abrirImpressao\('Comprovante de Reserva Nº '\+r\.id, corpo\)/.test(src), true);
  checa('e existe a regra de pagina para isso',
    /@page\{size:A4 landscape\}/.test(src), true);

  /* criado_em nunca pode ser enviado pelo app: é o que faz dele prova. */
  checa('criado_em nao entra no que o app grava',
    /criado_em:/.test(src.slice(src.indexOf('function _resAppToRow'), src.indexOf('function _resAppToRow') + 1400)), false);
});

console.log('\n' + '-'.repeat(50));
if (falhas) { console.error('FALHARAM ' + falhas + ' DE ' + (ok + falhas)); process.exit(1); }
console.log('TODOS OS TESTES PASSARAM (' + ok + ')');
console.log('-'.repeat(50));
