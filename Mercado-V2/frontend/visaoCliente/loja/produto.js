/* =====================================================
   Mercado V.2 - Página individual do produto (produto.html?codigo=...)
   Reaproveita as regras da loja: KG aceita decimais (passo 0,1),
   demais unidades só inteiros; nunca passa do estoque.
   ===================================================== */
'use strict';

const API = window.MERCADO_API;
const CHAVE_CARRINHO = 'mercadoV2_carrinho';
const CHAVE_SELECIONADOS = 'mercadoV2_selecionados';
const IMAGEM_PADRAO = `${API}/imagens_produtos/silhueta.jpg`;

const $ = (id) => document.getElementById(id);
const moeda = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const estado = { produto: null, unidades: {}, categorias: {}, fornecedores: {}, sessao: null };
let temporizadorToast = null;

/* ---------- utilidades ---------- */
function toast(texto, erro = false) {
    const t = $('toast');
    t.textContent = texto;
    t.classList.toggle('toast--erro', erro);
    t.hidden = false;
    clearTimeout(temporizadorToast);
    temporizadorToast = setTimeout(() => { t.hidden = true; }, 3500);
}

async function buscarJson(caminho) {
    const resposta = await fetch(`${API}${caminho}`, { credentials: 'include' });
    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok) throw Object.assign(new Error(dados.mensagem || `Erro ${resposta.status}`), { status: resposta.status });
    return dados;
}

function normalizar(p) {
    return {
        codigo: Number(p.codigo),
        nome: String(p.nome ?? ''),
        descricao: String(p.descricao ?? ''),
        preco: Number(p.preco),
        estoque: Number(p.estoque),
        id_categoria: p.id_categoria,
        id_fornecedor: p.id_fornecedor,
        id_unidade_medida: String(p.id_unidade_medida ?? '').trim().toUpperCase()
    };
}

const ehDecimal = (p) => p.id_unidade_medida === 'KG';
const regras = (p) => ({ decimal: ehDecimal(p), passo: ehDecimal(p) ? 0.1 : 1, minimo: ehDecimal(p) ? 0.1 : 1 });
const arredondar = (v, dec) => dec ? Math.round(v * 10) / 10 : Math.round(v);
const formatarQtd = (v, dec) => dec ? Number(v).toFixed(1).replace('.', ',') : String(v);

function lerCarrinho() {
    try {
        const lista = JSON.parse(localStorage.getItem(CHAVE_CARRINHO) || '[]');
        return Array.isArray(lista) ? lista : [];
    } catch (e) { return []; }
}

function lerSelecionados() {
    try {
        const lista = JSON.parse(localStorage.getItem(CHAVE_SELECIONADOS) || '[]');
        return new Set(Array.isArray(lista) ? lista.map(Number) : []);
    } catch (e) { return new Set(); }
}

function atualizarContador() {
    const n = lerCarrinho().length;
    $('contadorCarrinho').textContent = String(n);
}

function quantidadeNoCarrinho(codigo) {
    const item = lerCarrinho().find((i) => Number(i.codigo) === Number(codigo));
    return item ? Number(item.quantidade) : 0;
}

/* ---------- sessão / cabeçalho ---------- */
async function carregarSessao() {
    try {
        const dados = await buscarJson('/auth/minha-sessao');
        const s = dados.sessao;
        if (!s) return;
        const tipo = String(s.tipo_acesso || '').toUpperCase();
        if (tipo === 'GERENTE') { window.location.replace('../../visaoGerente/menu/menu.html'); return; }
        if (tipo === 'CAIXA') { window.location.replace('../../visaoCaixa/caixa.html'); return; }
        if (tipo === 'CLIENTE') {
            estado.sessao = s;
            $('linkEntrar').hidden = true;
            $('linkConta').hidden = false;
            $('textoPerfil').textContent = String(s.nome_pessoa || '').split(' ')[0];
            MercadoAvatar.preencher($('avatarCabecalho'), { nome: s.nome_pessoa, temFoto: s.tem_foto === true });
        }
    } catch (e) { /* visitante */ }
}

/* ---------- preenchimento ---------- */
function preencherProduto(p) {
    document.title = `${p.nome} - Mercado V.2`;
    $('nomeProduto').textContent = p.nome;
    $('precoProduto').textContent = moeda(p.preco);
    $('precoUnidade').textContent = ` / ${p.id_unidade_medida}`;
    $('fichaCategoria').textContent = estado.categorias[p.id_categoria] || '—';
    $('fichaFornecedor').textContent = estado.fornecedores[p.id_fornecedor] || '—';
    const nomeUn = estado.unidades[p.id_unidade_medida];
    $('fichaUnidade').textContent = nomeUn ? `${nomeUn} (${p.id_unidade_medida})` : (p.id_unidade_medida || '—');
    $('fichaCodigo').textContent = String(p.codigo);
    $('descricaoProduto').textContent = p.descricao || 'Este produto não possui informações adicionais.';
    $('rotuloUnidade').textContent = p.id_unidade_medida;

    const img = $('imagemProduto');
    img.alt = p.nome;
    img.src = `${API}/imagens_produtos/${encodeURIComponent(p.codigo)}.png`;
    img.addEventListener('error', () => { img.src = IMAGEM_PADRAO; }, { once: true });

    const r = regras(p);
    $('campoQuantidade').value = formatarQtd(r.minimo >= 1 ? 1 : 1, r.decimal);
    $('campoQuantidade').inputMode = r.decimal ? 'decimal' : 'numeric';
    atualizarEstoque();

    const migalhas = $('migalhas');
    migalhas.replaceChildren();
    const link = document.createElement('a'); link.href = 'loja.html'; link.textContent = 'Loja';
    migalhas.append(link);
    const cat = estado.categorias[p.id_categoria];
    if (cat) { migalhas.append(' › ', Object.assign(document.createElement('span'), { textContent: cat })); }
    migalhas.append(' › ', Object.assign(document.createElement('span'), { textContent: p.nome, ariaCurrent: 'page' }));
    migalhas.hidden = false;
}

function atualizarEstoque() {
    const p = estado.produto;
    const r = regras(p);
    const el = $('estoqueProduto');
    el.className = 'produto-detalhe__estoque';
    if (p.estoque <= 0) {
        el.textContent = 'Produto indisponível no momento';
        el.classList.add('produto-detalhe__estoque--zero');
        ['campoQuantidade', 'quantidadeMenos', 'quantidadeMais', 'botaoAdicionar'].forEach((id) => { $(id).disabled = true; });
        $('botaoAdicionar').textContent = 'Indisponível';
    } else {
        el.textContent = `${formatarQtd(p.estoque, r.decimal)} ${p.id_unidade_medida} em estoque`;
        if (p.estoque <= 10) el.classList.add('produto-detalhe__estoque--baixo');
    }
    const noCarrinho = quantidadeNoCarrinho(p.codigo);
    const s = $('situacaoCarrinho');
    if (noCarrinho > 0) {
        s.hidden = false;
        s.replaceChildren(`${formatarQtd(noCarrinho, r.decimal)} ${p.id_unidade_medida} deste produto no carrinho. `);
        const a = document.createElement('a'); a.href = 'loja.html?carrinho=1'; a.textContent = 'Ver carrinho';
        s.append(a);
    } else {
        s.hidden = true;
    }
}

/* ---------- quantidade ---------- */
function validarQuantidade(texto) {
    const p = estado.produto; const r = regras(p);
    let n = Number(String(texto).trim().replace(',', '.'));
    if (!Number.isFinite(n)) n = r.minimo;
    n = r.decimal ? arredondar(n, true) : Math.floor(n);
    if (n < r.minimo) n = r.minimo;
    let limitado = false;
    if (n > p.estoque) { n = p.estoque; limitado = true; }
    return { valor: n, limitado };
}

function corrigirCampo() {
    const { valor, limitado } = validarQuantidade($('campoQuantidade').value);
    $('campoQuantidade').value = formatarQtd(valor, ehDecimal(estado.produto));
    if (limitado) toast(`Estoque disponível: ${formatarQtd(estado.produto.estoque, ehDecimal(estado.produto))} ${estado.produto.id_unidade_medida}.`, true);
    return valor;
}

function configurarQuantidade() {
    $('campoQuantidade').addEventListener('change', corrigirCampo);
    $('quantidadeMenos').addEventListener('click', () => {
        const p = estado.produto; const r = regras(p);
        const atual = validarQuantidade($('campoQuantidade').value).valor;
        $('campoQuantidade').value = formatarQtd(Math.max(arredondar(atual - r.passo, r.decimal), r.minimo), r.decimal);
    });
    $('quantidadeMais').addEventListener('click', () => {
        const p = estado.produto; const r = regras(p);
        const atual = validarQuantidade($('campoQuantidade').value).valor;
        const novo = arredondar(atual + r.passo, r.decimal);
        if (novo > p.estoque) { toast(`Estoque disponível: ${formatarQtd(p.estoque, r.decimal)} ${p.id_unidade_medida}.`, true); return; }
        $('campoQuantidade').value = formatarQtd(novo, r.decimal);
    });
    $('campoQuantidade').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); adicionar(); } });
    $('botaoAdicionar').addEventListener('click', adicionar);
}

/* ---------- carrinho (permanece na página, sem abrir painel) ---------- */
async function adicionar() {
    const botao = $('botaoAdicionar');
    const quantidade = corrigirCampo();
    botao.disabled = true;
    try {
        // Confere o estoque atual no banco antes de adicionar.
        const dados = await buscarJson(`/produto/${encodeURIComponent(estado.produto.codigo)}`);
        const atual = normalizar(dados.produto);
        estado.produto = atual;
        const r = regras(atual);

        if (atual.estoque <= 0) { atualizarEstoque(); toast('Este produto está indisponível no momento.', true); return; }

        const carrinho = lerCarrinho();
        const existente = carrinho.find((i) => Number(i.codigo) === atual.codigo);
        const ja = existente ? Number(existente.quantidade) : 0;
        const novoTotal = arredondar(ja + quantidade, r.decimal);

        if (novoTotal > atual.estoque) {
            const restante = Math.max(0, arredondar(atual.estoque - ja, r.decimal));
            toast(`Estoque insuficiente. Disponível: ${formatarQtd(atual.estoque, r.decimal)} ${atual.id_unidade_medida}; ` +
                `já no carrinho: ${formatarQtd(ja, r.decimal)}; você ainda pode adicionar ${formatarQtd(restante, r.decimal)}.`, true);
            atualizarEstoque();
            return;
        }

        if (existente) {
            existente.quantidade = novoTotal;
            existente.preco = atual.preco;
            existente.nome = atual.nome;
        } else {
            carrinho.push({ codigo: atual.codigo, nome: atual.nome, preco: atual.preco, id_unidade_medida: atual.id_unidade_medida, quantidade: novoTotal });
        }

        const selecionados = lerSelecionados();
        selecionados.add(atual.codigo);

        localStorage.setItem(CHAVE_CARRINHO, JSON.stringify(carrinho));
        localStorage.setItem(CHAVE_SELECIONADOS, JSON.stringify([...selecionados]));

        atualizarContador();
        atualizarEstoque();
        $('campoQuantidade').value = formatarQtd(1, r.decimal);
        toast('Produto adicionado ao carrinho!');
    } catch (erro) {
        toast(erro.message || 'Não foi possível adicionar ao carrinho. Tente novamente.', true);
    } finally {
        if (estado.produto.estoque > 0) botao.disabled = false;
    }
}

/* ---------- imagem ampliada ---------- */
const zoom = { nivel: 1 };

function aplicarZoom() {
    const img = $('lightboxImagem');
    const palco = $('lightboxPalco');
    if (zoom.nivel <= 1) {
        img.style.width = ''; img.style.height = ''; img.style.maxWidth = '100%'; img.style.maxHeight = '100%';
        img.style.cursor = 'zoom-in';
    } else {
        const base = Math.min(palco.clientWidth, palco.clientHeight) - 32;
        img.style.maxWidth = 'none'; img.style.maxHeight = 'none';
        img.style.width = `${Math.max(base, 200) * zoom.nivel}px`;
        img.style.height = 'auto';
        img.style.cursor = 'zoom-out';
    }
}

function abrirLightbox() {
    $('lightboxImagem').src = $('imagemProduto').currentSrc || $('imagemProduto').src;
    $('lightboxImagem').alt = estado.produto.nome;
    zoom.nivel = 1;
    $('lightbox').hidden = false;
    document.body.style.overflow = 'hidden';
    aplicarZoom();
    $('zoomFechar').focus();
}

function fecharLightbox() {
    $('lightbox').hidden = true;
    document.body.style.overflow = '';
    $('botaoAmpliar').focus();
}

function configurarLightbox() {
    $('botaoAmpliar').addEventListener('click', abrirLightbox);
    $('zoomFechar').addEventListener('click', fecharLightbox);
    $('zoomMais').addEventListener('click', () => { zoom.nivel = Math.min(4, +(zoom.nivel + 0.5).toFixed(1)); aplicarZoom(); });
    $('zoomMenos').addEventListener('click', () => { zoom.nivel = Math.max(1, +(zoom.nivel - 0.5).toFixed(1)); aplicarZoom(); });
    $('lightboxImagem').addEventListener('click', () => { zoom.nivel = zoom.nivel > 1 ? 1 : 2.5; aplicarZoom(); });
    $('lightboxPalco').addEventListener('click', (e) => { if (e.target === $('lightboxPalco')) fecharLightbox(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('lightbox').hidden) fecharLightbox(); });
    window.addEventListener('resize', () => { if (!$('lightbox').hidden) aplicarZoom(); });
}

/* ---------- relacionados ---------- */
function montarRelacionados(todos) {
    const atual = estado.produto;
    const vistos = new Set([atual.codigo]);
    const lista = [];
    const empurrar = (p) => { if (!vistos.has(p.codigo)) { vistos.add(p.codigo); lista.push(p); } };

    // Primeiro a mesma categoria; se faltar, completa com outros produtos.
    todos.filter((p) => p.id_categoria === atual.id_categoria).forEach(empurrar);
    if (lista.length < 8) todos.filter((p) => p.estoque > 0).forEach((p) => { if (lista.length < 8) empurrar(p); });

    if (!lista.length) return;
    const trilha = $('relTrilha');
    trilha.replaceChildren();
    lista.slice(0, 16).forEach((p) => {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.className = 'cartao-rel' + (p.estoque <= 0 ? ' cartao-rel--esgotado' : '');
        a.href = `produto.html?codigo=${encodeURIComponent(p.codigo)}`;
        a.setAttribute('aria-label', `Ver ${p.nome}`);
        const img = document.createElement('img');
        img.loading = 'lazy'; img.alt = '';
        img.src = `${API}/imagens_produtos/${encodeURIComponent(p.codigo)}.png`;
        img.addEventListener('error', () => { img.src = IMAGEM_PADRAO; }, { once: true });
        const nome = Object.assign(document.createElement('span'), { className: 'cartao-rel__nome', textContent: p.nome });
        const preco = Object.assign(document.createElement('span'), { className: 'cartao-rel__preco', textContent: moeda(p.preco) });
        preco.append(Object.assign(document.createElement('small'), { textContent: ` / ${p.id_unidade_medida}` }));
        a.append(img, nome, preco);
        if (p.estoque <= 0) a.append(Object.assign(document.createElement('span'), { className: 'cartao__estoque cartao__estoque--esgotado', textContent: 'Indisponível' }));
        li.append(a);
        trilha.append(li);
    });
    $('relacionados').hidden = false;

    const atualizarSetas = () => {
        const max = trilha.scrollWidth - trilha.clientWidth - 2;
        $('relAnterior').hidden = trilha.scrollLeft <= 2;
        $('relProximo').hidden = trilha.scrollLeft >= max || max <= 0;
    };
    const rolar = (dir) => trilha.scrollBy({ left: dir * trilha.clientWidth * 0.85, behavior: 'smooth' });
    $('relAnterior').addEventListener('click', () => rolar(-1));
    $('relProximo').addEventListener('click', () => rolar(1));
    trilha.addEventListener('scroll', atualizarSetas, { passive: true });
    trilha.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') rolar(1); if (e.key === 'ArrowLeft') rolar(-1); });
    window.addEventListener('resize', atualizarSetas);
    requestAnimationFrame(atualizarSetas);
}

/* ---------- inicialização ---------- */
async function inicializar() {
    atualizarContador();
    window.addEventListener('storage', atualizarContador);
    configurarQuantidade();
    configurarLightbox();
    carregarSessao();

    const codigo = new URLSearchParams(window.location.search).get('codigo') || '';
    if (!/^\d{1,18}$/.test(codigo)) {
        $('carregando').textContent = 'Produto não encontrado.';
        return;
    }

    try {
        const [dp, du, dc, df, dl] = await Promise.all([
            buscarJson(`/produto/${codigo}`),
            buscarJson('/unidade_medida/listar').catch(() => null),
            buscarJson('/categoria/listar').catch(() => null),
            buscarJson('/fornecedor/listar').catch(() => null),
            buscarJson('/produto/listar').catch(() => null)
        ]);

        ((du && du.unidades) || []).forEach((u) => { estado.unidades[String(u.id_unidade_medida).trim().toUpperCase()] = u.nome_unidade_medida; });
        ((dc && dc.categorias) || []).forEach((c) => { estado.categorias[c.id_categoria] = c.nome_categoria; });
        ((df && df.fornecedores) || []).forEach((f) => { estado.fornecedores[f.id_fornecedor] = f.nome_fornecedor; });

        estado.produto = normalizar(dp.produto);
        preencherProduto(estado.produto);
        $('carregando').hidden = true;
        $('produto').hidden = false;

        if (dl && Array.isArray(dl.produtos)) montarRelacionados(dl.produtos.map(normalizar));
    } catch (erro) {
        $('carregando').textContent = erro.status === 404
            ? 'Produto não encontrado.'
            : 'Não foi possível carregar o produto. Verifique se o servidor está em execução.';
        const voltar = Object.assign(document.createElement('a'), { href: 'loja.html', textContent: ' Voltar à loja' });
        $('carregando').append(voltar);
    }
}

document.addEventListener('DOMContentLoaded', inicializar);
