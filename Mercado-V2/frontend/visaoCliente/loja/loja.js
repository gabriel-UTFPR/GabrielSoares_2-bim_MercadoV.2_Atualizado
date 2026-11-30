/* =====================================================
   Mercado V.2 - Lógica da loja (loja.js)

   Organização:
   1) Configurações        6) Quantidade dos produtos
   2) Utilitários          7) Cartão de produto
   3) Comunicação (API)    8) Carrossel
   4) Sessão do usuário    9) Grade e pesquisa
   5) Catálogo            10) Carrinho
                          11) Perfil, eventos e inicialização
   ===================================================== */
'use strict';

/* =====================================================
   1) CONFIGURAÇÕES
   Tudo o que pode mudar fica aqui, em um só lugar.
   ===================================================== */
const CONFIG = {
    // Endereço do backend (o mesmo usado nas telas do gerente)
    URL_API: window.MERCADO_API,

    // ---- AUTENTICAÇÃO ----
    // O backend atual NÃO possui rota de sessão nem de logout.
    // Enquanto estiverem null, a loja trata todo mundo como visitante.
    // Quando existirem, coloque o caminho aqui (ex.: '/auth/sessao').
    // Formato esperado da resposta de ROTA_SESSAO:
    //   { sucesso: true, usuario: { nome_pessoa: '...', tipo: 'cliente' | 'gerente',
    //                               cadastro_completo: true | false } }
    ROTA_SESSAO: '/auth/minha-sessao',
    ROTA_LOGOUT: '/auth/logout',

    // ---- PÁGINAS (caminhos relativos a frontend/visaoCliente/) ----
    PAGINA_MENU_GERENTE: '../../visaoGerente/menu/menu.html',
    PAGINA_LOGIN: '../../login/login.html',                   // ainda não existe
    PAGINA_MEUS_PEDIDOS: '../meusPedidos/pedidos.html',
    PAGINA_DADOS_CONTA: '../minhaConta/conta.html',
    PAGINA_FINALIZAR: '../checkout/revisao/revisao.html',                     // ainda não existe

    // ---- CARRINHO ----
    CHAVE_CARRINHO: 'mercadoV2_carrinho',
    CHAVE_SELECIONADOS: 'mercadoV2_selecionados',
    // ---- CARROSSEL ----
    CARROSSEL_MAXIMO_PRODUTOS: 8,
    CARROSSEL_INTERVALO_MS: 5000,

    // ---- INTERFACE ----
    TOAST_DURACAO_MS: 2500,
    UNIDADE_DECIMAL: 'KG'   // única unidade que aceita quantidade decimal
};

/* Estado da página (dados que mudam enquanto o cliente usa a loja) */
const estado = {
    produtos: [],            // catálogo completo (já normalizado)
    unidades: {},            // { 'KG': 'Quilograma', ... }
    idsCarrossel: new Set(), // ids dos produtos que estão no carrossel
    termoPesquisa: '',       // pesquisa aplicada no momento
    filtros: { categoria: '', fornecedor: '', precoMin: '', precoMax: '', ordem: '' },
    categorias: {},          // { id: nome }
    fornecedores: {},        // { id: nome }
    carrinho: [],  
    selecionados: new Set(), // IDs dos produtos selecionados para compra          // itens do carrinho
    sessao: { tipo: 'visitante', nome: '', cadastroCompleto: false, ehGerente: false },
    carrossel: { posicao: 0, total: 0, timer: null }
};

/* =====================================================
   2) UTILITÁRIOS
   ===================================================== */
const $ = (id) => document.getElementById(id);
const selecionarTodosCarrinho = $('selecionarTodosCarrinho');
const formatadorMoeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const formatarMoeda = (valor) => formatadorMoeda.format(valor);

/* Cria elementos com textContent (nunca innerHTML), evitando
   que dados vindos do backend sejam interpretados como HTML. */
function criarElemento(tag, opcoes = {}, filhos = []) {
    const elemento = document.createElement(tag);
    if (opcoes.classe) elemento.className = opcoes.classe;
    if (opcoes.texto !== undefined) elemento.textContent = opcoes.texto;
    if (opcoes.atributos) {
        Object.entries(opcoes.atributos).forEach(([nome, valor]) => elemento.setAttribute(nome, valor));
    }
    filhos.forEach((filho) => elemento.appendChild(filho));
    return elemento;
}

/* Remove acentos e maiúsculas para a pesquisa ("pao" encontra "Pão") */
function normalizarTexto(texto) {
    return String(texto)
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .trim();
}

function embaralhar(lista) {
    const copia = [...lista];
    for (let i = copia.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copia[i], copia[j]] = [copia[j], copia[i]];
    }
    return copia;
}

let temporizadorToast = null;
function mostrarMensagem(texto, ehErro = false) {
    const toast = $('toast');
    toast.textContent = texto;
    toast.classList.toggle('toast--erro', ehErro);
    toast.hidden = false;
    clearTimeout(temporizadorToast);
    temporizadorToast = setTimeout(() => { toast.hidden = true; }, CONFIG.TOAST_DURACAO_MS);
}

function mostrarAviso(texto, ehInformacao = false, filhoExtra = null) {
    const aviso = $('aviso');
    aviso.replaceChildren(document.createTextNode(texto));
    if (filhoExtra) {
        aviso.appendChild(document.createTextNode(' '));
        aviso.appendChild(filhoExtra);
    }
    aviso.classList.toggle('aviso--info', ehInformacao);
    aviso.hidden = false;
}

function esconderAviso() {
    $('aviso').hidden = true;
}

/* =====================================================
   3) COMUNICAÇÃO COM O BACKEND
   Todas as respostas do projeto seguem { sucesso, ... }
   ===================================================== */
async function buscarJson(caminho, opcoes = {}) {
    const resposta = await fetch(`${CONFIG.URL_API}${caminho}`, opcoes);
    let dados = null;
    try {
        dados = await resposta.json();
    } catch (erro) {
        throw new Error('Resposta inválida do servidor.');
    }
    if (!resposta.ok || dados.sucesso === false) {
        throw new Error(dados.mensagem || `Erro ${resposta.status} ao consultar o servidor.`);
    }
    return dados;
}

/* Transforma o produto vindo do banco em um objeto com tipos corretos.
   O PostgreSQL devolve NUMERIC (preco) como texto, por isso o Number(). */
function normalizarProduto(bruto) {
    return {
        codigo: Number(bruto.codigo),
        nome: String(bruto.nome ?? ''),
        descricao: String(bruto.descricao ?? ''),
        preco: Number(bruto.preco),
        estoque: Number(bruto.estoque),
        id_categoria: bruto.id_categoria,
        id_fornecedor: bruto.id_fornecedor,
        id_unidade_medida: String(bruto.id_unidade_medida ?? '').trim().toUpperCase()
    };
}

/* Consulta o estoque ATUAL de um produto (GET /produto/:id) */
async function buscarProdutoAtualizado(idProduto) {
    const dados = await buscarJson(`/produto/${encodeURIComponent(idProduto)}`);
    return normalizarProduto(dados.produto);
}

/* As imagens são salvas pelo backend como imagens/<codigo>.png */
function urlImagemProduto(idProduto) {
    return `${CONFIG.URL_API}/imagens_produtos/${encodeURIComponent(idProduto)}.png`;
}
const URL_IMAGEM_PADRAO = `${CONFIG.URL_API}/imagens_produtos/silhueta.jpg`;

function criarImagem(idProduto, descricao, classe) {
    const imagem = criarElemento('img', {
        classe,
        atributos: { src: urlImagemProduto(idProduto), alt: descricao, loading: 'lazy' }
    });
    // Se o produto não tem imagem cadastrada, usa a silhueta padrão do projeto
    imagem.addEventListener('error', () => { imagem.src = URL_IMAGEM_PADRAO; }, { once: true });
    return imagem;
}

/* =====================================================
   4) SESSÃO DO USUÁRIO
   ===================================================== */
async function carregarSessao() {
    if (!CONFIG.ROTA_SESSAO) return;

    try {
        const dados = await buscarJson(CONFIG.ROTA_SESSAO, {
            credentials: 'include'
        });

        const sessao = dados.sessao;

        if (!sessao) {
            estado.sessao = {
                tipo: 'visitante',
                nome: '',
                cadastroCompleto: false,
                ehGerente: false
            };
            return;
        }

        const tipoAcesso = String(sessao.tipo_acesso || '').toUpperCase();

        if (tipoAcesso === 'GERENTE') {
            estado.sessao = {
                tipo: 'gerente',
                nome: String(sessao.nome_pessoa || ''),
                cadastroCompleto: false,
                ehGerente: true
            };
        } else if (tipoAcesso === 'CAIXA') {
            estado.sessao = { tipo: 'caixa', nome: String(sessao.nome_pessoa || ''), cadastroCompleto: false, ehGerente: false };
        } else if (tipoAcesso === 'CLIENTE') {
            estado.sessao = {
                tipo: 'cliente',
                nome: String(sessao.nome_pessoa || ''),
                cadastroCompleto: true,
                ehGerente: sessao.eh_gerente === true,
                ehOperadorCaixa: sessao.eh_operador_caixa === true,
                temFoto: sessao.tem_foto === true
            };
        } else {
            estado.sessao = {
                tipo: 'visitante',
                nome: '',
                cadastroCompleto: false,
                ehGerente: false
            };
        }

    } catch (erro) {
        estado.sessao = {
            tipo: 'visitante',
            nome: '',
            cadastroCompleto: false,
            ehGerente: false
        };
    }

    if (estado.sessao.tipo === 'gerente') {
        window.location.replace(CONFIG.PAGINA_MENU_GERENTE);
    }
    if (estado.sessao.tipo === 'caixa') {
        window.location.replace('../../visaoCaixa/caixa.html');
    }
}

const estaConectado = () => estado.sessao.tipo === 'cliente';
const cadastroIncompleto = () => estaConectado() && !estado.sessao.cadastroCompleto;

/* =====================================================
   5) CATÁLOGO
   ===================================================== */
async function carregarCatalogo() {
    $('mensagemCarregando').hidden = false;
    $('mensagemCarregando').textContent = 'Carregando produtos...';
    try {
        const [dadosProdutos, dadosUnidades, dadosCategorias, dadosFornecedores] = await Promise.all([
            buscarJson('/produto/listar'),
            buscarJson('/unidade_medida/listar').catch(() => null), // não é fatal
            buscarJson('/categoria/listar').catch(() => null),
            buscarJson('/fornecedor/listar').catch(() => null)
        ]);

        estado.categorias = {};
        estado.fornecedores = {};
        ((dadosCategorias && dadosCategorias.categorias) || []).forEach((c) => { estado.categorias[c.id_categoria] = c.nome_categoria; });
        ((dadosFornecedores && dadosFornecedores.fornecedores) || []).forEach((f) => { estado.fornecedores[f.id_fornecedor] = f.nome_fornecedor; });

        estado.produtos = dadosProdutos.produtos.map(normalizarProduto);
        preencherOpcoesFiltro();
        estado.unidades = {};
        if (dadosUnidades && Array.isArray(dadosUnidades.unidades)) {
            dadosUnidades.unidades.forEach((u) => {
                estado.unidades[String(u.id_unidade_medida).trim().toUpperCase()] = u.nome_unidade_medida;
            });
        }

        atualizarAvisoCadastro();
        $('mensagemCarregando').hidden = true;
        construirCarrossel();
        renderizarGrade();
        reconciliarCarrinhoComCatalogo();
    } catch (erro) {
        console.error('Erro ao carregar o catálogo:', erro);
        $('mensagemCarregando').textContent = 'Não foi possível carregar os produtos.';
        const botaoTentar = criarElemento('button', {
            classe: 'botao botao--primario', texto: 'Tentar novamente', atributos: { type: 'button' }
        });
        botaoTentar.addEventListener('click', carregarCatalogo);
        mostrarAviso(`Falha ao comunicar com o servidor (${CONFIG.URL_API}). Verifique se o backend está em execução.`, false, botaoTentar);
    }
}

/* =====================================================
   6) QUANTIDADE DOS PRODUTOS
   KG aceita decimais (passo 0,1). As demais unidades: inteiros.
   ===================================================== */
function regrasQuantidade(produto) {
    const decimal = produto.id_unidade_medida === CONFIG.UNIDADE_DECIMAL;
    return { decimal, passo: decimal ? 0.1 : 1, minimo: decimal ? 0.1 : 1 };
}

function arredondarQuantidade(valor, decimal) {
    return decimal ? Math.round(valor * 10) / 10 : Math.round(valor);
}

function formatarQuantidade(valor, decimal) {
    return decimal ? valor.toFixed(1).replace('.', ',') : String(valor);
}

/* Todo produto começa com quantidade 1 (exibida como "1" ou "1,0" para kg),
   mesmo que o menor valor permitido para kg seja 0,1. */
function quantidadeInicial() {
    return 1;
}

/* Converte o texto digitado em um valor válido (nunca <= 0 nem > estoque).
   Devolve { valor, limitadoPeloEstoque } */
function validarQuantidadeDigitada(texto, produto) {
    const { decimal, minimo } = regrasQuantidade(produto);
    let numero = Number(String(texto).trim().replace(',', '.'));
    if (!Number.isFinite(numero)) numero = minimo;

    numero = decimal ? arredondarQuantidade(numero, true) : Math.floor(numero);
    if (numero < minimo) numero = minimo;

    let limitadoPeloEstoque = false;
    if (numero > produto.estoque) {
        numero = produto.estoque;
        limitadoPeloEstoque = true;
    }
    return { valor: numero, limitadoPeloEstoque };
}

/* =====================================================
   7) CARTÃO DE PRODUTO (usado no carrossel e na grade)
   ===================================================== */
function criarCartaoProduto(produto) {
    const disponivel = produto.estoque > 0;
    const regras = regrasQuantidade(produto);
    const sigla = produto.id_unidade_medida;

    const imagem = criarImagem(produto.codigo, produto.nome, 'cartao__imagem');

    const preco = criarElemento('p', { classe: 'cartao__preco', texto: formatarMoeda(produto.preco) }, [
        criarElemento('small', { texto: ` / ${sigla}` })
    ]);

    const descricao = criarElemento('p', { classe: 'cartao__descricao', texto: produto.nome });

    // --- Controle de quantidade: [-] [campo] [+] unidade ---
    const botaoMenos = criarElemento('button', {
        classe: 'quantidade__botao', texto: '−',
        atributos: { type: 'button', 'aria-label': 'Diminuir quantidade' }
    });
    const botaoMais = criarElemento('button', {
        classe: 'quantidade__botao', texto: '+',
        atributos: { type: 'button', 'aria-label': 'Aumentar quantidade' }
    });
    const campo = criarElemento('input', {
        classe: 'quantidade__campo',
        atributos: {
            type: 'text',
            inputmode: regras.decimal ? 'decimal' : 'numeric',
            'aria-label': `Quantidade de ${produto.nome}`,
            value: formatarQuantidade(quantidadeInicial(produto), regras.decimal)
        }
    });
    const rotuloUnidade = criarElemento('span', {
        classe: 'quantidade__unidade', texto: sigla,
        atributos: { title: estado.unidades[sigla] || sigla }
    });
    const blocoQuantidade = criarElemento('div', { classe: 'quantidade' }, [botaoMenos, campo, botaoMais, rotuloUnidade]);

    const botaoAdicionar = criarElemento('button', {
        classe: 'botao botao--primario botao--largo',
        texto: disponivel ? 'Adicionar ao carrinho' : 'Indisponível',
        atributos: { type: 'button' }
    });

    // Imagem e nome levam à página individual do produto.
    const urlProduto = `produto.html?codigo=${encodeURIComponent(produto.codigo)}`;
    const linkProduto = criarElemento('a', {
        classe: 'cartao__link', atributos: { href: urlProduto, 'aria-label': `Ver detalhes de ${produto.nome}` }
    }, [imagem, preco, descricao]);

    const filhos = [linkProduto];
    if (!disponivel) {
        filhos.push(criarElemento('p', { classe: 'cartao__estoque cartao__estoque--esgotado', texto: 'Produto indisponível no momento' }));
        campo.disabled = botaoMenos.disabled = botaoMais.disabled = botaoAdicionar.disabled = true;
    }
    filhos.push(blocoQuantidade, botaoAdicionar);

    // --- Comportamento ---
    const aplicarValor = (valor) => {
        campo.value = formatarQuantidade(valor, regras.decimal);
    };

    const corrigirCampo = () => {
        const { valor, limitadoPeloEstoque } = validarQuantidadeDigitada(campo.value, produto);
        aplicarValor(valor);
        if (limitadoPeloEstoque) {
            mostrarMensagem(`Estoque disponível: ${formatarQuantidade(produto.estoque, regras.decimal)} ${sigla}.`, true);
        }
        return valor;
    };

    campo.addEventListener('change', corrigirCampo);

    botaoMenos.addEventListener('click', () => {
        const atual = validarQuantidadeDigitada(campo.value, produto).valor;
        const novo = arredondarQuantidade(atual - regras.passo, regras.decimal);
        aplicarValor(Math.max(novo, regras.minimo));
    });

    botaoMais.addEventListener('click', () => {
        const atual = validarQuantidadeDigitada(campo.value, produto).valor;
        const novo = arredondarQuantidade(atual + regras.passo, regras.decimal);
        if (novo > produto.estoque) {
            mostrarMensagem(`Estoque disponível: ${formatarQuantidade(produto.estoque, regras.decimal)} ${sigla}.`, true);
            aplicarValor(Math.min(atual, produto.estoque));
            return;
        }
        aplicarValor(novo);
    });

    botaoAdicionar.addEventListener('click', async () => {
        const quantidade = corrigirCampo();
        botaoAdicionar.disabled = true;
        const adicionou = await adicionarAoCarrinho(produto, quantidade);
        botaoAdicionar.disabled = false;
        if (adicionou) aplicarValor(quantidadeInicial(produto));
    });

    return criarElemento('article', { classe: 'cartao' }, filhos);
}

/* =====================================================
   8) CARROSSEL
   ===================================================== */
function construirCarrossel() {
    pararCarrossel();
    const secao = $('secaoCarrossel');
    const trilha = $('carrosselTrilha');
    trilha.replaceChildren();
    estado.idsCarrossel = new Set();

    // Só entram produtos com estoque. No máximo metade do catálogo,
    // para a grade nunca ficar vazia por causa do carrossel.
    const comEstoque = estado.produtos.filter((p) => p.estoque > 0);
    const quantidade = Math.min(CONFIG.CARROSSEL_MAXIMO_PRODUTOS, Math.floor(comEstoque.length / 2));

    if (quantidade < 1) {
        secao.hidden = true;
        return;
    }

    const escolhidos = embaralhar(comEstoque).slice(0, quantidade);
    escolhidos.forEach((produto) => {
        estado.idsCarrossel.add(produto.codigo);
        trilha.appendChild(criarElemento('li', {}, [criarCartaoProduto(produto)]));
    });

    estado.carrossel.posicao = 0;
    estado.carrossel.total = escolhidos.length;
    secao.hidden = false;
    atualizarCarrossel();
    iniciarCarrossel();
}

function colunasVisiveisCarrossel() {
    const valor = getComputedStyle(document.documentElement).getPropertyValue('--colunas-carrossel');
    return parseInt(valor, 10) || 4;
}

function atualizarCarrossel() {
    const { total } = estado.carrossel;
    const colunas = colunasVisiveisCarrossel();
    const posicaoMaxima = Math.max(0, total - colunas);
    const precisaNavegar = posicaoMaxima > 0;

    estado.carrossel.posicao = Math.min(estado.carrossel.posicao, posicaoMaxima);
    $('carrosselTrilha').style.transform = `translateX(-${estado.carrossel.posicao * (100 / colunas)}%)`;
    $('carrosselAnterior').hidden = !precisaNavegar;
    $('carrosselProximo').hidden = !precisaNavegar;
}

function moverCarrossel(direcao) {
    const posicaoMaxima = Math.max(0, estado.carrossel.total - colunasVisiveisCarrossel());
    if (posicaoMaxima === 0) return;

    let nova = estado.carrossel.posicao + direcao;
    if (nova > posicaoMaxima) nova = 0;           // passou do fim: volta ao início
    if (nova < 0) nova = posicaoMaxima;           // antes do início: vai ao fim
    estado.carrossel.posicao = nova;
    atualizarCarrossel();
}

function iniciarCarrossel() {
    pararCarrossel();
    if (estado.carrossel.total <= colunasVisiveisCarrossel()) return;
    estado.carrossel.timer = setInterval(() => moverCarrossel(1), CONFIG.CARROSSEL_INTERVALO_MS);
}

function pararCarrossel() {
    clearInterval(estado.carrossel.timer);
    estado.carrossel.timer = null;
}

/* =====================================================
   9) GRADE E PESQUISA
   ===================================================== */
function renderizarGrade() {
    const grade = $('gradeProdutos');
    const info = $('infoPesquisa');
    grade.replaceChildren();

    const termo = normalizarTexto(estado.termoPesquisa);
    const filtrando = Boolean(termo) || filtrosAtivos() > 0 || Boolean(estado.filtros.ordem);
    $('secaoCarrossel').hidden = filtrando || estado.carrossel.total === 0;

    // Pesquisa por texto + categoria + fornecedor + faixa de preço, todos combinados.
    const correspondentes = ordenarProdutos(
        estado.produtos.filter((p) => (!termo || normalizarTexto(p.nome).includes(termo)) && passaNosFiltros(p))
    );

    // Regra fundamental: produtos do carrossel NÃO aparecem na grade.
    // Com pesquisa, filtro ou ordenação ativos, o carrossel some e tudo aparece na grade.
    const naGrade = filtrando
        ? correspondentes
        : correspondentes.filter((p) => !estado.idsCarrossel.has(p.codigo));

    const noCarrossel = correspondentes.length - naGrade.length;

    naGrade.forEach((produto) => {
        grade.appendChild(criarElemento('li', {}, [criarCartaoProduto(produto)]));
    });

    // Mensagem quando nenhum produto corresponde aos filtros
    const vazio = $('mensagemVazio');
    if (naGrade.length === 0 && noCarrossel === 0 && estado.produtos.length > 0) {
        vazio.textContent = 'Nenhum produto corresponde à pesquisa e aos filtros selecionados. Tente alterar ou limpar os filtros.';
        vazio.hidden = false;
    } else {
        vazio.hidden = true;
    }

    // Texto informativo
    if (!termo && filtrosAtivos() === 0) {
        info.hidden = true;
        $('tituloCatalogo').textContent = 'Todos os produtos';
    } else {
        $('tituloCatalogo').textContent = termo ? 'Resultado da pesquisa' : 'Produtos filtrados';
        let texto = termo
            ? `${naGrade.length} produto(s) encontrado(s) para "${estado.termoPesquisa.trim()}".`
            : `${naGrade.length} produto(s) encontrado(s).`;
        if (noCarrossel > 0) {
            texto += ` ${noCarrossel} produto(s) encontrado(s) já aparece(m) em destaque no carrossel acima.`;
        }
        if (naGrade.length === 0 && noCarrossel === 0) {
            texto = 'Nenhum produto encontrado.';
        }
        info.textContent = texto;
        info.hidden = false;
    }
    if (!termo && naGrade.length === 0 && estado.produtos.length === 0) {
        info.textContent = 'Nenhum produto cadastrado.';
        info.hidden = false;
    }
}

/* ---------- Filtros e ordenação ---------- */
function filtrosAtivos() {
    const f = estado.filtros;
    return [f.categoria, f.fornecedor, f.precoMin, f.precoMax].filter((v) => v !== '').length;
}

function passaNosFiltros(p) {
    const f = estado.filtros;
    if (f.categoria !== '' && String(p.id_categoria) !== f.categoria) return false;
    if (f.fornecedor !== '' && String(p.id_fornecedor) !== f.fornecedor) return false;
    if (f.precoMin !== '' && p.preco < Number(f.precoMin)) return false;
    if (f.precoMax !== '' && p.preco > Number(f.precoMax)) return false;
    return true;
}

function ordenarProdutos(lista) {
    const ordem = estado.filtros.ordem;
    if (!ordem) return lista;
    const copia = lista.slice();
    const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });
    if (ordem === 'nome-asc') copia.sort(porNome);
    if (ordem === 'nome-desc') copia.sort((a, b) => porNome(b, a));
    if (ordem === 'preco-asc') copia.sort((a, b) => a.preco - b.preco || porNome(a, b));
    if (ordem === 'preco-desc') copia.sort((a, b) => b.preco - a.preco || porNome(a, b));
    return copia;
}

function preencherOpcoesFiltro() {
    // Lista todas as categorias/fornecedores cadastrados (e os que só aparecem nos produtos).
    const preencher = (idSelect, mapa, usados) => {
        const select = $(idSelect);
        const atual = select.value;
        const primeira = select.firstElementChild;
        select.replaceChildren(primeira);
        usados.forEach((id) => { if (!(id in mapa)) mapa[id] = `Código ${id}`; });
        Object.entries(mapa)
            .sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'))
            .forEach(([id, nome]) => select.appendChild(criarElemento('option', { texto: nome, atributos: { value: id } })));
        select.value = atual;
    };
    preencher('filtroCategoria', estado.categorias, new Set(estado.produtos.map((p) => String(p.id_categoria))));
    preencher('filtroFornecedor', estado.fornecedores, new Set(estado.produtos.map((p) => String(p.id_fornecedor))));
}

function atualizarContadorFiltros() {
    const n = filtrosAtivos();
    $('contadorFiltros').textContent = String(n);
    $('contadorFiltros').hidden = n === 0;
}

/* Lê os campos e aplica na hora, sem botão "aplicar". */
function aplicarFiltrosDaTela() {
    const min = $('filtroPrecoMin').value;
    const max = $('filtroPrecoMax').value;
    estado.filtros = {
        categoria: $('filtroCategoria').value,
        fornecedor: $('filtroFornecedor').value,
        precoMin: min !== '' && Number(min) >= 0 ? min : '',
        precoMax: max !== '' && Number(max) >= 0 ? max : '',
        ordem: $('selectOrdem').value
    };
    const invertido = estado.filtros.precoMin !== '' && estado.filtros.precoMax !== '' &&
        Number(estado.filtros.precoMin) > Number(estado.filtros.precoMax);
    atualizarContadorFiltros();
    if (invertido) {
        $('mensagemVazio').textContent = 'O preço mínimo não pode ser maior que o preço máximo.';
        $('mensagemVazio').hidden = false;
        $('gradeProdutos').replaceChildren();
        return;
    }
    renderizarGrade();
}

function limparFiltros() {
    ['filtroCategoria', 'filtroFornecedor', 'filtroPrecoMin', 'filtroPrecoMax', 'selectOrdem'].forEach((id) => { $(id).value = ''; });
    aplicarFiltrosDaTela();
}

function configurarFiltros() {
    $('botaoFiltros').addEventListener('click', () => {
        const painel = $('painelFiltros');
        painel.hidden = !painel.hidden;
        $('botaoFiltros').setAttribute('aria-expanded', String(!painel.hidden));
    });
    ['filtroCategoria', 'filtroFornecedor', 'selectOrdem'].forEach((id) => $(id).addEventListener('change', aplicarFiltrosDaTela));
    ['filtroPrecoMin', 'filtroPrecoMax'].forEach((id) => $(id).addEventListener('input', aplicarFiltrosDaTela));
    $('botaoLimparFiltros').addEventListener('click', limparFiltros);
}

function executarPesquisa() {
    estado.termoPesquisa = $('campoPesquisa').value;
    renderizarGrade();
}

function limparPesquisa() {
    $('campoPesquisa').value = '';
    $('botaoLimparPesquisa').hidden = true;

    estado.termoPesquisa = '';

    renderizarGrade();

    $('campoPesquisa').focus();
}

/* =====================================================
   10) CARRINHO (guardado no localStorage)
   Cada item: { codigo, nome, preco, id_unidade_medida, quantidade }
   ===================================================== */
function lerCarrinhoSalvo() {
    try {
        const lista = JSON.parse(localStorage.getItem(CONFIG.CHAVE_CARRINHO) || '[]');
        if (!Array.isArray(lista)) return [];
        return lista
            .filter((i) => i && Number.isFinite(Number(i.codigo ?? i.id_produto)) && Number(i.quantidade) > 0)
            .map((i) => ({
                codigo: Number(i.codigo ?? i.id_produto),
                nome: String(i.nome ?? i.descricao ?? ''),
                preco: Number(i.preco) || 0,
                id_unidade_medida: String(i.id_unidade_medida ?? '').toUpperCase(),
                quantidade: Number(i.quantidade)
            }));
    } catch (erro) {
        return [];
    }
}

function lerSelecionadosSalvos() {
    try {
        const lista = JSON.parse(
            localStorage.getItem(CONFIG.CHAVE_SELECIONADOS) || '[]'
        );

        if (!Array.isArray(lista)) return new Set();

        return new Set(
            lista.map(Number).filter(Number.isFinite)
        );
    } catch (erro) {
        return new Set();
    }
}

function salvarSelecionados() {
    try {
        localStorage.setItem(
            CONFIG.CHAVE_SELECIONADOS,
            JSON.stringify([...estado.selecionados])
        );
    } catch (erro) {
        mostrarMensagem('Não foi possível salvar os produtos selecionados.', true);
    }
}

function salvarCarrinho() {
    try {
        localStorage.setItem(CONFIG.CHAVE_CARRINHO, JSON.stringify(estado.carrinho));
    } catch (erro) {
        mostrarMensagem('Não foi possível salvar o carrinho neste navegador.', true);
    }
}

/* O cadastro incompleto bloqueia novas adições */
function podeAdicionarAoCarrinho() {
    if (cadastroIncompleto()) {
        mostrarMensagem('Complete os dados da sua conta antes de adicionar novos produtos.', true);
        return false;
    }
    return true;
}

/* Devolve true se o produto foi realmente adicionado */
async function adicionarAoCarrinho(produto, quantidade) {
    if (!podeAdicionarAoCarrinho()) return false;

    // Confere o estoque atual no banco (pode ter mudado desde que a página abriu)
    let atual;
    try {
        atual = await buscarProdutoAtualizado(produto.codigo);
    } catch (erro) {
        console.error('Erro ao verificar estoque:', erro);
        mostrarMensagem('Não foi possível verificar o estoque. Tente novamente.', true);
        return false;
    }
    Object.assign(produto, atual); // atualiza preço/estoque conhecidos

    const regras = regrasQuantidade(atual);
    const sigla = atual.id_unidade_medida;

    if (atual.estoque <= 0) {
        mostrarMensagem('Este produto está indisponível no momento.', true);
        return false;
    }

    const existente = estado.carrinho.find((i) => i.codigo === atual.codigo);
    const jaNoCarrinho = existente ? existente.quantidade : 0;
    const novoTotal = arredondarQuantidade(jaNoCarrinho + quantidade, regras.decimal);

    if (novoTotal > atual.estoque) {
        const restante = Math.max(0, arredondarQuantidade(atual.estoque - jaNoCarrinho, regras.decimal));
        mostrarMensagem(
            `Estoque insuficiente. Disponível: ${formatarQuantidade(atual.estoque, regras.decimal)} ${sigla}; ` +
            `já no carrinho: ${formatarQuantidade(jaNoCarrinho, regras.decimal)} ${sigla}; ` +
            `você ainda pode adicionar ${formatarQuantidade(restante, regras.decimal)} ${sigla}.`, true);
        return false;
    }

    if (existente) {
        existente.quantidade = novoTotal;              // soma em vez de substituir
        existente.preco = atual.preco;
        existente.nome = atual.nome;
    } else {
        estado.carrinho.push({
            codigo: atual.codigo,
            nome: atual.nome,
            preco: atual.preco,
            id_unidade_medida: sigla,
            quantidade: novoTotal
        });
    }

       estado.selecionados.add(atual.codigo);

    salvarCarrinho();
    salvarSelecionados();
    renderizarCarrinho();
    mostrarMensagem('Produto adicionado ao carrinho!');
    return true;
}

async function alterarQuantidadeNoCarrinho(idProduto, direcao) {
    const item = estado.carrinho.find((i) => i.codigo === idProduto);
    if (!item) return;

    const regras = regrasQuantidade(item);
    const novo = arredondarQuantidade(item.quantidade + direcao * regras.passo, regras.decimal);
    if (novo < regras.minimo) return; // nunca zero: para tirar, use "Remover"

    if (direcao > 0) {
        try {
            const atual = await buscarProdutoAtualizado(idProduto);
            if (novo > atual.estoque) {
                mostrarMensagem(`Estoque disponível: ${formatarQuantidade(atual.estoque, regras.decimal)} ${item.id_unidade_medida}.`, true);
                return;
            }
        } catch (erro) {
            mostrarMensagem('Não foi possível verificar o estoque. Tente novamente.', true);
            return;
        }
    }

    item.quantidade = novo;
    salvarCarrinho();
    renderizarCarrinho();
}

function removerDoCarrinho(idProduto) {
    estado.carrinho = estado.carrinho.filter((i) => i.codigo !== idProduto);
    estado.selecionados.delete(idProduto);

    salvarCarrinho();
    salvarSelecionados();
    renderizarCarrinho();
}

/* Depois que o catálogo carrega, atualiza preços e corrige itens
   que ficaram sem estoque ou deixaram de existir. */
function reconciliarCarrinhoComCatalogo() {
    let mudou = false;
    let removidos = 0;

    estado.carrinho = estado.carrinho.filter((item) => {
        const produto = estado.produtos.find((p) => p.codigo === item.codigo);
        if (!produto || produto.estoque <= 0) { removidos++; mudou = true; return false; }

        const regras = regrasQuantidade(produto);
        if (item.quantidade > produto.estoque) {
            item.quantidade = produto.estoque;
            mudou = true;
        }
        if (item.preco !== produto.preco || item.nome !== produto.nome) {
            item.preco = produto.preco;
            item.nome = produto.nome;
            mudou = true;
        }
        item.id_unidade_medida = produto.id_unidade_medida;
        item.quantidade = arredondarQuantidade(item.quantidade, regras.decimal);
        return true;
    });

    if (mudou) {
        salvarCarrinho();
        renderizarCarrinho();
        mostrarMensagem(removidos > 0
            ? 'Alguns itens do carrinho foram ajustados ou removidos por falta de estoque.'
            : 'O carrinho foi atualizado com os preços e estoques atuais.', removidos > 0);
    }
}

function calcularSubtotal(item) {
    return Math.round(item.preco * item.quantidade * 100) / 100;
}



function criarItemCarrinho(item) {
    const regras = regrasQuantidade(item);
    const sigla = item.id_unidade_medida;

    // Caixa para selecionar ou desmarcar o produto
    const selecao = criarElemento('input', {
        classe: 'item-carrinho__selecao',
        atributos: {
            type: 'checkbox',
            'data-acao': 'selecionar',
            'data-id': item.codigo,
            'aria-label': `Selecionar ${item.nome}`
        }
    });

    selecao.checked = estado.selecionados.has(item.codigo);

    const rotuloSelecao = criarElemento('label', {
        classe: 'item-carrinho__rotulo'
    }, [
        selecao,
        document.createTextNode(' Selecionar')
    ]);

    const botaoMenos = criarElemento('button', {
        classe: 'quantidade__botao', texto: '−',
        atributos: {
            type: 'button',
            'data-acao': 'diminuir',
            'data-id': item.codigo,
            'aria-label': 'Diminuir quantidade'
        }
    });

    const botaoMais = criarElemento('button', {
        classe: 'quantidade__botao', texto: '+',
        atributos: {
            type: 'button',
            'data-acao': 'aumentar',
            'data-id': item.codigo,
            'aria-label': 'Aumentar quantidade'
        }
    });

    const valor = criarElemento('span', {
        classe: 'quantidade__unidade',
        texto: `${formatarQuantidade(item.quantidade, regras.decimal)} ${sigla}`
    });

    const controle = criarElemento('div', {
        classe: 'quantidade'
    }, [botaoMenos, valor, botaoMais]);

    const botaoRemover = criarElemento('button', {
        classe: 'item-carrinho__remover',
        texto: 'Remover',
        atributos: {
            type: 'button',
            'data-acao': 'remover',
            'data-id': item.codigo
        }
    });

    const detalhes = criarElemento('div', {}, [
        rotuloSelecao,
        criarElemento('p', {
            classe: 'item-carrinho__nome',
            texto: item.nome
        }),
        criarElemento('p', {
            classe: 'item-carrinho__preco',
            texto: `${formatarMoeda(item.preco)} / ${sigla}`
        }),
        criarElemento('div', {
            classe: 'item-carrinho__linha'
        }, [controle, botaoRemover]),
        criarElemento('p', {
            classe: 'item-carrinho__subtotal',
            texto: `Subtotal: ${formatarMoeda(calcularSubtotal(item))}`
        })
    ]);

    return criarElemento('li', {
        classe: 'item-carrinho'
    }, [
        criarImagem(item.codigo, item.nome, 'item-carrinho__imagem'),
        detalhes
    ]);
}




function renderizarCarrinho() {
    const lista = $('listaCarrinho');
    lista.replaceChildren();

    estado.carrinho.forEach((item) => {
        lista.appendChild(criarItemCarrinho(item));
    });

    const vazio = estado.carrinho.length === 0;

    $('carrinhoVazio').hidden = !vazio;
    $('rodapeCarrinho').hidden = vazio;

    // Calcula somente os produtos selecionados.
    const selecionados = estado.carrinho.filter((item) =>
        estado.selecionados.has(item.codigo)
    );

    const total = selecionados.reduce(
        (soma, item) => soma + calcularSubtotal(item),
        0
    );

    $('totalCarrinho').textContent = formatarMoeda(
        Math.round(total * 100) / 100
    );

    // O contador continua mostrando todos os produtos do carrinho.
    $('contadorCarrinho').textContent = String(estado.carrinho.length);
    // Atualiza a visibilidade e o estado do checkbox "Selecionar todos"
const labelSelecionarTodos = $('labelSelecionarTodosCarrinho');

labelSelecionarTodos.hidden = estado.carrinho.length === 0;

selecionarTodosCarrinho.checked =
    estado.carrinho.length > 0 &&
    estado.selecionados.size === estado.carrinho.length;
    // Atualiza o checkbox "Selecionar todos"
    selecionarTodosCarrinho.checked =
    estado.carrinho.length > 0 &&
    estado.selecionados.size === estado.carrinho.length;
}



let elementoAntesDoCarrinho = null;
function abrirCarrinho() {
    elementoAntesDoCarrinho = document.activeElement;
    $('painelCarrinho').classList.add('painel-carrinho--aberto');
    $('painelCarrinho').setAttribute('aria-hidden', 'false');
    $('fundoCarrinho').hidden = false;
    document.body.classList.add('sem-rolagem');
    $('botaoFecharCarrinho').focus();
}

function fecharCarrinho() {
    $('painelCarrinho').classList.remove('painel-carrinho--aberto');
    $('painelCarrinho').setAttribute('aria-hidden', 'true');
    $('fundoCarrinho').hidden = true;
    document.body.classList.remove('sem-rolagem');
    if (elementoAntesDoCarrinho) elementoAntesDoCarrinho.focus();
}

const carrinhoEstaAberto = () => $('painelCarrinho').classList.contains('painel-carrinho--aberto');

function finalizarCompra() {
    if (estado.selecionados.size === 0) {
    mostrarMensagem('Selecione pelo menos um produto para continuar.', true);
    return;
}
    if (!estaConectado()) {
        mostrarMensagem('Faça login para finalizar a compra. Seu carrinho será mantido.');
        window.location.href = CONFIG.PAGINA_LOGIN;
        return;
    }
    if (cadastroIncompleto()) {
        mostrarMensagem('Complete os dados da sua conta antes de finalizar a compra.', true);
        return;
    }
    window.location.href = CONFIG.PAGINA_FINALIZAR;
}

/* =====================================================
   11) PERFIL, EVENTOS E INICIALIZAÇÃO
   ===================================================== */
function atualizarPerfil() {
    const texto = $('textoPerfil');
    const icone = $('botaoPerfil').querySelector('.icone');
    let avatar = $('botaoPerfil').querySelector('.avatar');
    if (estaConectado()) {
        texto.textContent = estado.sessao.nome.split(' ')[0] || 'Minha conta';
        // Foto de perfil (ou inicial do nome) no lugar do ícone genérico.
        if (!avatar) {
            avatar = criarElemento('span', { atributos: { style: '--avatar-tam: 28px' } });
            $('botaoPerfil').insertBefore(avatar, icone);
        }
        MercadoAvatar.preencher(avatar, { nome: estado.sessao.nome, temFoto: estado.sessao.temFoto });
        $('botaoPerfil').classList.add('acoes__botao--avatar');
    } else {
        texto.textContent = 'Entrar';
        if (avatar) avatar.remove();
        $('botaoPerfil').classList.remove('acoes__botao--avatar');
    }

    $('linkMeusPedidos').href = CONFIG.PAGINA_MEUS_PEDIDOS;
    $('linkDadosConta').href = CONFIG.PAGINA_DADOS_CONTA;
    $('botaoTrocarGerente').hidden = !(
        estaConectado() && estado.sessao.ehGerente
    );
    $('botaoTrocarCaixa').hidden = !(
        estaConectado() && estado.sessao.ehOperadorCaixa
    );

    atualizarAvisoCadastro();
}

/* Mostra o aviso de cadastro incompleto (ou limpa o aviso, se não houver) */
function atualizarAvisoCadastro() {
    if (cadastroIncompleto()) {
        const link = criarElemento('a', { texto: 'Completar dados da conta', atributos: { href: CONFIG.PAGINA_DADOS_CONTA } });
        mostrarAviso('Seu cadastro está incompleto. Complete os dados da conta antes de adicionar novos produtos.', true, link);
    } else {
        esconderAviso();
    }
}

function alternarMenuPerfil(abrir) {
    const menu = $('menuPerfil');
    const mostrar = abrir ?? menu.hidden;
    menu.hidden = !mostrar;
    $('botaoPerfil').setAttribute('aria-expanded', String(mostrar));
}

async function trocarParaGerente() {
    const botao = $('botaoTrocarGerente');
    botao.disabled = true;
    botao.textContent = 'Alterando acesso...';

    try {
        const resultado = await buscarJson('/auth/trocar-acesso', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ tipoAcesso: 'GERENTE' })
        });

        if (resultado.proximaEtapa !== 'ENTRAR_GERENCIAMENTO') {
            throw new Error('O servidor não confirmou a troca para gerente.');
        }

        window.location.href = '../../visaoGerente/menu/menu.html';
    } catch (erro) {
        console.error('Erro ao trocar para gerente:', erro);
        mostrarMensagem(erro.message || 'Não foi possível trocar para gerente.', true);
        botao.disabled = false;
        botao.textContent = 'Acessar gerenciamento';
    }
}

async function trocarParaCaixa() {
    const botao = $('botaoTrocarCaixa');
    botao.disabled = true;
    botao.textContent = 'Alterando acesso...';

    try {
        const resultado = await buscarJson('/auth/trocar-acesso', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ tipoAcesso: 'CAIXA' })
        });

        if (resultado.proximaEtapa !== 'ENTRAR_CAIXA') {
            throw new Error('O servidor não confirmou a troca para o caixa.');
        }

        window.location.href = '../../visaoCaixa/caixa.html';
    } catch (erro) {
        console.error('Erro ao trocar para o caixa:', erro);
        mostrarMensagem(erro.message || 'Não foi possível acessar o caixa.', true);
        botao.disabled = false;
        botao.textContent = 'Acessar caixa';
    }
}

async function sairDaConta() {
    if (!CONFIG.ROTA_LOGOUT) {
        mostrarMensagem('A rota de saída ainda não existe no backend.', true);
        return;
    }
    try {
        await buscarJson(CONFIG.ROTA_LOGOUT, { method: 'POST', credentials: 'include' });
        window.location.reload(); // o carrinho continua no localStorage
    } catch (erro) {
        mostrarMensagem('Não foi possível sair da conta. Tente novamente.', true);
    }
}

function configurarEventos() {
    // Pesquisa: só executa ao clicar no botão
    $('botaoPesquisar').addEventListener('click', executarPesquisa);
   // Botão para limpar a pesquisa
$('botaoLimparPesquisa').addEventListener('click', () => {
    limparPesquisa();
});

// Selecionar ou desmarcar produtos no carrinho
$('listaCarrinho').addEventListener('change', (e) => {
    const checkbox = e.target.closest('input[data-acao="selecionar"]');

    if (!checkbox) return;

    const id = Number(checkbox.dataset.id);

    if (checkbox.checked) {
        estado.selecionados.add(id);
    } else {
        estado.selecionados.delete(id);
    }

    salvarSelecionados();
    renderizarCarrinho();
});

selecionarTodosCarrinho.addEventListener('change', () => {
    if (selecionarTodosCarrinho.checked) {
        estado.selecionados = new Set(
            estado.carrinho.map((item) => Number(item.codigo))
        );
    } else {
        estado.selecionados.clear();
    }

    salvarSelecionados();
    renderizarCarrinho();
});
    $('campoPesquisa').addEventListener('input', (e) => {
        $('botaoLimparPesquisa').hidden = e.target.value === '';
    });

    configurarFiltros();

    // Carrossel
    $('carrosselAnterior').addEventListener('click', () => { moverCarrossel(-1); iniciarCarrossel(); });
    $('carrosselProximo').addEventListener('click', () => { moverCarrossel(1); iniciarCarrossel(); });
    const areaCarrossel = $('secaoCarrossel');
    areaCarrossel.addEventListener('mouseenter', pararCarrossel);
    areaCarrossel.addEventListener('mouseleave', iniciarCarrossel);
    areaCarrossel.addEventListener('focusin', pararCarrossel);
    areaCarrossel.addEventListener('focusout', iniciarCarrossel);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) pararCarrossel(); else iniciarCarrossel();
    });
    window.addEventListener('resize', () => { atualizarCarrossel(); iniciarCarrossel(); });

    // Carrinho
    $('botaoCarrinho').addEventListener('click', abrirCarrinho);
    $('botaoFecharCarrinho').addEventListener('click', fecharCarrinho);
    $('fundoCarrinho').addEventListener('click', fecharCarrinho);
    $('botaoContinuarComprando').addEventListener('click', fecharCarrinho);
    $('botaoFinalizar').addEventListener('click', finalizarCompra);

    // Botões dentro da lista do carrinho (delegação de eventos)
    $('listaCarrinho').addEventListener('click', (e) => {
        const botao = e.target.closest('button[data-acao]');
        if (!botao) return;
        const id = Number(botao.dataset.id);
        if (botao.dataset.acao === 'remover') removerDoCarrinho(id);
        if (botao.dataset.acao === 'aumentar') alterarQuantidadeNoCarrinho(id, 1);
        if (botao.dataset.acao === 'diminuir') alterarQuantidadeNoCarrinho(id, -1);
    });

    // Perfil
    $('botaoPerfil').addEventListener('click', () => {
        if (estaConectado()) {
            alternarMenuPerfil();
        } else {
            window.location.href = CONFIG.PAGINA_LOGIN;
        }
    });
    $('botaoSair').addEventListener('click', sairDaConta);
    $('botaoTrocarGerente').addEventListener('click', trocarParaGerente);
    $('botaoTrocarCaixa').addEventListener('click', trocarParaCaixa);
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.perfil')) alternarMenuPerfil(false);
    });

    // Tecla Esc fecha carrinho e menu
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if (carrinhoEstaAberto()) fecharCarrinho();
        alternarMenuPerfil(false);
    });

    // Se o carrinho mudar em outra aba, atualiza esta
   window.addEventListener('storage', (e) => {
    if (e.key === CONFIG.CHAVE_CARRINHO) {
        estado.carrinho = lerCarrinhoSalvo();

        estado.selecionados = new Set(
            [...estado.selecionados].filter(
                (id) => estado.carrinho.some((item) => item.codigo === id)
            )
        );

        salvarSelecionados();
        renderizarCarrinho();
    }

    if (e.key === CONFIG.CHAVE_SELECIONADOS) {
        estado.selecionados = lerSelecionadosSalvos();
        renderizarCarrinho();
    }
});
}

async function inicializar() {
    configurarEventos();
    estado.carrinho = lerCarrinhoSalvo();
estado.selecionados = lerSelecionadosSalvos();

// Na primeira utilização, todos os produtos ficam selecionados.
// Na primeira utilização, todos os produtos ficam selecionados.
if (localStorage.getItem(CONFIG.CHAVE_SELECIONADOS) === null) {
    estado.selecionados = new Set(
        estado.carrinho.map((item) => item.codigo)
    );
    salvarSelecionados();
}

// Remove seleções de produtos que não estão mais no carrinho.
estado.selecionados = new Set(
    [...estado.selecionados].filter(
        (id) => estado.carrinho.some((item) => item.codigo === id)
    )
);

salvarSelecionados();
renderizarCarrinho();                    // mostra o carrinho salvo imediatamente

    await carregarSessao();                     // pode redirecionar o gerente
    atualizarPerfil();

    await carregarCatalogo();

    // Vindo da página do produto ("Ver carrinho"): abre o painel.
    if (new URLSearchParams(window.location.search).get('carrinho') === '1') abrirCarrinho();
}

document.addEventListener('DOMContentLoaded', inicializar);