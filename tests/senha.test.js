// Testes das telas de senha: pedir o link, definir a nova, e trocar.
// Rodar:  node tests/senha.test.js

const { carregar, lerFonte } = require('./extrair');

let ok = 0, falhas = 0;
function checa(descricao, obtido, esperado) {
  const igual = JSON.stringify(obtido) === JSON.stringify(esperado);
  if (igual) { ok++; console.log('  ✓ ' + descricao); }
  else { falhas++; console.log('  ✗ ' + descricao + '\n      esperado: ' + JSON.stringify(esperado) + '\n      obtido:   ' + JSON.stringify(obtido)); }
}
function bloco(titulo, fn) { console.log('\n' + titulo); fn(); }

const api = carregar(['senhaRegras', 'senhaValida'], { SENHA_MINIMO: 8 });

// ── As regras ─────────────────────────────────────────────────────────
bloco('A senha diz o que falta enquanto a pessoa digita', () => {
  /* Descobrir a regra DEPOIS de errar e o que faz a pessoa tentar tres vezes
     e desistir -- ainda mais quem chegou ali por ter esquecido a senha. */
  const falta = (n, r) => api.senhaRegras(n, r).filter((x) => !x.ok).map((x) => x.texto);

  checa('vazia: falta tudo', falta('', ''),
    ['Pelo menos 8 caracteres', 'Alguma letra', 'Algum número', 'As duas iguais']);
  checa('curta demais', falta('ab1', 'ab1'), ['Pelo menos 8 caracteres']);
  checa('so numeros', falta('12345678', '12345678'), ['Alguma letra']);
  checa('so letras', falta('abcdefgh', 'abcdefgh'), ['Algum número']);
  checa('digitou diferente na segunda', falta('segredo123', 'segredo124'), ['As duas iguais']);
  checa('tudo certo', falta('segredo123', 'segredo123'), []);

  checa('valida so quando cumpre tudo', api.senhaValida('segredo123', 'segredo123'), true);
  checa('e nao valida com as duas vazias', api.senhaValida('', ''), false);
  // Oito e o minimo do cadastro publico (comecar.html). Os dois lugares onde
  // alguem cria senha no AdminPro pedem a mesma coisa.
  checa('oito caracteres bastam', api.senhaValida('abcdefg1', 'abcdefg1'), true);
  checa('sete nao', api.senhaValida('abcdef1', 'abcdef1'), false);
});

// ── O que a tela faz ──────────────────────────────────────────────────
bloco('Nada de caixinha do navegador', () => {
  const src = lerFonte();
  /* Antes eram tres prompt() seguidos de alert(). Num celular isso e uma
     janela do sistema operacional, sem nada do AdminPro, logo depois de a
     pessoa clicar num link que chegou por e-mail -- a cara de um golpe. */
  checa('o prompt de senha saiu', /prompt\('Defina sua NOVA senha/.test(src), false);
  checa('e o alert de senha tambem', /alert\('✓ Senha alterada com sucesso/.test(src), false);
  checa('existe a tela de definir', /id="m-senha"/.test(src), true);
  checa('e a de pedir o link', /id="m-esqueci"/.test(src), true);

  /* As duas aparecem SOBRE a tela de login (uma para pedir o link, a outra
     quando a pessoa volta pelo e-mail, ainda deslogada). O .modal-ov comum
     fica abaixo do #login-screen e abriria atras dela -- invisivel, e o
     botao pareceria quebrado. Achado testando no navegador. */
  checa('ficam acima da tela de login',
    /#m-esqueci, #m-senha\{ z-index:10000 \}/.test(src), true);

  /* Chegando pelo link nao ha "cancelar": a sessao de recuperacao ja esta
     aberta, e fechar sem definir deixa a pessoa numa tela a que nao sabe
     voltar. */
  checa('sem cancelar quando veio do link',
    /_msen\('msen-cancelar'\)\.style\.display = definir \? 'none' : '';/.test(src), true);

  // Entrar com a senha nova fecha a sessao de recuperacao.
  checa('depois de definir, sai para entrar de novo',
    /_senhaModo === 'definir'[\s\S]{0,320}signOut\(\)/.test(src), true);
});

bloco('Pedir o link nao entrega quem tem conta', () => {
  const src = lerFonte();
  /* Dizer "este e-mail nao existe" entregaria, a quem perguntasse, quais
     enderecos tem conta no condominio. A confirmacao e a mesma sempre. */
  checa('a confirmacao e condicional, nunca afirmativa',
    /tiver cadastro no AdminPro, o link chega/.test(src), true);
  checa('e erro do servidor nao vira mensagem na tela',
    /if\(r\.error\) console\.warn\('reset senha'/.test(src), true);
  /* Menos o limite de envio: esse diz a pessoa para esperar, em vez de
     deixa-la clicando sem entender por que nada chega. */
  checa('limite de envio e a excecao, e e dito',
    /rate\|limit\|too many[\s\S]{0,200}Muitas tentativas seguidas/.test(src), true);
  checa('avisa para olhar o spam', /caixa de spam/.test(src), true);
});

bloco('Trocar a senha sem fingir que esqueceu', () => {
  const src = lerFonte();
  /* Antes o unico caminho era o "Esqueci minha senha" da tela de login: para
     mudar por vontade propria, a pessoa tinha que sair, pedir um e-mail e
     esperar o link chegar. */
  checa('existe o botao de alterar', /onclick="senhaAbrirTrocar\(\)"/.test(src), true);
  checa('e ele abre no modo certo',
    /function senhaAbrirTrocar\(\)\{ _senhaAbrir\('trocar'\); \}/.test(src), true);
  // A funcao antiga saiu junto com o ultimo chamador dela.
  checa('a funcao antiga nao ficou para tras', /function esqueciSenha\(/.test(src), false);
  // O link do login passa a abrir a tela nova.
  checa('o link do login abre a tela nova',
    /onclick="esqueciAbrir\(\);return false;"/.test(src), true);
});

// ── O portal nao pode abrir vazio ─────────────────────────────────────
bloco('Um modulo quebrado nao derruba a tela inicial', () => {
  const src = lerFonte();
  /* initApp prepara os modulos e SO DEPOIS chama showPanel, que e o que
     coloca a pessoa em alguma tela. Sem protecao, um unico modulo cujo dado
     nao chegou deixava o portal aberto e vazio: a pessoa entra e nao ve tela
     nenhuma, sem nada escrito explicando. Achado auditando o login no
     navegador -- initFin estourou em Object.keys(undefined). */
  checa('a preparacao dos modulos e protegida',
    /function initApp\(\)\{[\s\S]{0,620}try\{[\s\S]{0,400}initFin\(\)[\s\S]{0,420}catch\(e\)/.test(src), true);
  checa('e showPanel vem depois, fora do try',
    src.indexOf('catch(e){ console.error(\'preparacao dos modulos') < src.indexOf('showPanel(dest)'), true);
  checa('popSel aceita modulo que nao chegou',
    /Object\.keys\(data\|\|\{\}\)/.test(src), true);
});

// ── As mensagens do login ─────────────────────────────────────────────
bloco('O login fala português', () => {
  const src = lerFonte();
  /* Sao as primeiras frases que 300 moradores vao ler do sistema. Estavam
     sem acento ("invalidas", "nao encontrado", "aprovacao"). */
  checa('senha errada', /E-mail ou senha incorretos/.test(src), true);
  checa('sem cadastro', /Cadastro não encontrado\. Solicite seu acesso à administração/.test(src), true);
  checa('aguardando aprovacao', /aguardando aprovação da administração/.test(src), true);
  checa('bloqueado diz o que fazer', /bloqueado\. Fale com a administração/.test(src), true);
  checa('nao sobrou texto sem acento',
    /Credenciais invalidas|Cadastro nao encontrado|pendente de aprovacao|Servico indisponivel/.test(src), false);
  /* O aviso nasce VAZIO no HTML: antes vinha com "Credenciais inválidas"
     escrito, e qualquer leitura do elemento antes do primeiro erro devolvia
     uma acusacao que ninguem tinha provocado. */
  checa('o aviso nasce vazio', /<p class="login-err" id="lerr"><\/p>/.test(src), true);
});

console.log('\n' + '-'.repeat(50));
if (falhas) { console.error('FALHARAM ' + falhas + ' DE ' + (ok + falhas)); process.exit(1); }
console.log('TODOS OS TESTES PASSARAM (' + ok + ')');
console.log('-'.repeat(50));
