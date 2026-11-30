/* =====================================================
   Mercado V.2 - Caixa físico
   - Produtos por código de barras (digitado ou scanner), nome ou "qtd*código"
   - Quantidade: KG aceita decimais; demais unidades só inteiros
   - Estoque validado ao adicionar, ao alterar e na confirmação (servidor + banco)
   - Uma única forma de pagamento por venda
   - Cancelar venda em andamento só limpa a tela (nada foi registrado)
   ===================================================== */
'use strict';

const API = window.MERCADO_API;
const CPF_CONSUMIDOR_FINAL = '00000000000';
const NOMES_FORMA = { DINHEIRO: 'Dinheiro', PIX: 'Pix', CREDITO: 'Crédito', DEBITO: 'Débito', VALE_REFEICAO: 'Vale-refeição' };

const $ = (id) => document.getElementById(id);
const el = (tag, props, filhos) => {
    const e = document.createElement(tag);
    Object.entries(props || {}).forEach(([k, v]) => {
        if (v === undefined || v === null) return;
        if (k === 'classe') e.className = v; else if (k === 'texto') e.textContent = v;
        else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
    });
    (filhos || []).forEach((f) => e.append(f));
    return e;
};

/* ---------- estado ---------- */
const venda = {
    itens: [],                       // { codigo, nome, preco, estoque, unidade, milesimos }
    cliente: { cpf: CPF_CONSUMIDOR_FINAL, nome: 'Consumidor final', confirmado: true },
    chave: novaChave(),
    concluida: false,
    enviando: false
};
let sessao = null;
let resultadoBusca = [];
let indiceBusca = -1;
let qtdPendenteBusca = 1;
let temporizadorBusca = null;
let contadorBusca = 0;

function novaChave() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return `v-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

/* ---------- formatação ---------- */
const brl = (centavos) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const ehKg = (u) => String(u).toUpperCase() === 'KG';
function formatarQtd(milesimos, unidade) {
    const n = milesimos / 1000;
    return ehKg(unidade) ? n.toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 }) : String(Math.round(n));
}
function formatarCpf(d) {
    const s = String(d || '').replace(/\D/g, '').slice(0, 11);
    return s.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2');
}
const centavosDoPreco = (p) => Math.round(Number(p) * 100);
const subtotalCent = (i) => Math.round(centavosDoPreco(i.preco) * i.milesimos / 1000);
function totalCent() {
    const soma = venda.itens.reduce((s, i) => s + centavosDoPreco(i.preco) * i.milesimos, 0);
    return Math.round(soma / 1000);   // mesmo arredondamento do banco: soma exata e depois centavos
}

/* "1,5" -> 1500 milésimos. Devolve null se inválido. */
function parseQuantidade(texto) {
    const t = String(texto).trim().replace(/\s/g, '').replace(',', '.');
    if (!/^\d+(\.\d{1,3})?$/.test(t)) return null;
    const m = Math.round(Number(t) * 1000);
    return m > 0 && m <= 999999000 ? m : null;
}
function parseDinheiro(texto) {
    let t = String(texto).replace(/[^\d,.]/g, '');
    if (!t) return null;
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    else if ((t.match(/\./g) || []).length > 1) t = t.replace(/\./g, '');
    if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
    return Math.round(Number(t) * 100);
}

/* ---------- comunicação ---------- */
async function api(caminho, opcoes) {
    const resposta = await fetch(`${API}${caminho}`, { credentials: 'include', ...opcoes });
    const dados = await resposta.json().catch(() => ({}));
    if (resposta.status === 401 || resposta.status === 403 && /operador|gerente|cargo/i.test(dados.mensagem || '')) {
        window.location.replace('../login/login.html');
        throw new Error('Sessão encerrada.');
    }
    if (!resposta.ok || dados.sucesso === false) {
        const erro = new Error(dados.mensagem || `Erro ${resposta.status}`);
        erro.status = resposta.status;
        throw erro;
    }
    return dados;
}

/* ---------- mensagens ---------- */
function mensagem(texto, tipo) {
    const m = $('mensagemEntrada');
    m.textContent = texto || '';
    m.className = `entrada__mensagem ${tipo || ''}`;
}
const focarEntrada = () => { if (!venda.concluida) $('campoEntrada').focus(); };

/* =====================================================
   ENTRADA: código, nome ou quantidade*código
   ===================================================== */
function interpretar(texto) {
    const t = String(texto).trim();
    const m = t.match(/^([\d.,]+)\s*\*\s*(.*)$/);
    if (!m) return { quantidade: 1000, termo: t, informada: false };
    const q = parseQuantidade(m[1]);
    return { quantidade: q, termo: m[2].trim(), informada: true, invalida: q === null };
}

/* ---------- leitor de código de barras (scanner) ----------
   O scanner "digita" o código inteiro em poucos milissegundos. Quando a sequência de
   dígitos chega rápido, o produto é adicionado sozinho, sem precisar apertar Enter.
   O Enter enviado pelo scanner (ou digitado) também adiciona normalmente. */
const leitura = { ultimo: 0, intervalos: [], temporizador: null };
let processandoEntrada = false;

function pareceLeituraDeScanner() {
    const { termo, invalida } = interpretar($('campoEntrada').value);
    if (invalida || !/^\d{8,18}$/.test(termo)) return false;
    const iv = leitura.intervalos;
    if (iv.length < 5) return false;
    const media = iv.reduce((a, b) => a + b, 0) / iv.length;
    return media < 50;   // digitação humana fica bem acima disso
}

function acompanharDigitacao(evento) {
    const agora = performance.now();
    const delta = agora - leitura.ultimo;
    leitura.ultimo = agora;
    if (delta > 250) leitura.intervalos = []; else leitura.intervalos.push(delta);

    clearTimeout(leitura.temporizador);
    const colado = evento && evento.inputType === 'insertFromPaste' &&
        /^\d{8,18}$/.test(interpretar($('campoEntrada').value).termo);

    if (colado || pareceLeituraDeScanner()) {
        leitura.temporizador = setTimeout(() => {
            if (colado || pareceLeituraDeScanner()) processarEntrada();
        }, colado ? 0 : 80);
    }
}

async function processarEntrada() {
    clearTimeout(leitura.temporizador);
    if (processandoEntrada) return;
    const campo = $('campoEntrada');
    const bruto = campo.value;
    if (!bruto.trim()) return;

    processandoEntrada = true;
    try {
        await executarEntrada(campo, bruto);
    } finally {
        processandoEntrada = false;
        leitura.intervalos = [];
        focarEntrada();
    }
}

async function executarEntrada(campo, bruto) {

    // Enter com a lista de nomes aberta: escolhe o item destacado.
    if (resultadoBusca.length && indiceBusca >= 0) {
        escolherResultado(indiceBusca);
        return;
    }

    const { quantidade, termo, invalida } = interpretar(bruto);
    if (invalida) { mensagem('Quantidade inválida. Use, por exemplo, 3*código ou 1,5*código (até 3 casas decimais).', 'erro'); return; }
    if (!termo) { mensagem('Informe o código ou o nome do produto depois do "*".', 'erro'); return; }

    try {
        if (/^\d{1,18}$/.test(termo)) {
            const { produto } = await api(`/caixa/produtos/${termo}`);
            adicionar(produto, quantidade);
            campo.value = '';
        } else {
            const { produtos } = await api(`/caixa/produtos?q=${encodeURIComponent(termo)}`);
            if (!produtos.length) { mensagem(`Nenhum produto encontrado para "${termo}".`, 'erro'); return; }
            if (produtos.length === 1) { adicionar(produtos[0], quantidade); campo.value = ''; fecharBusca(); }
            else { qtdPendenteBusca = quantidade; mostrarBusca(produtos); }
        }
    } catch (erro) {
        if (erro.status === 404) mensagem(`Produto não encontrado: ${termo}`, 'erro');
        else mensagem(erro.message, 'erro');
    }
}

/* ---------- busca por nome (lista) ---------- */
function mostrarBusca(produtos) {
    resultadoBusca = produtos;
    indiceBusca = produtos.length ? 0 : -1;
    const ul = $('listaBusca');
    ul.replaceChildren();
    produtos.forEach((p, i) => {
        const semEstoque = p.estoque <= 0;
        const li = el('li', { role: 'option', 'aria-selected': String(i === indiceBusca), onclick: () => escolherResultado(i) }, [
            el('span', { classe: 'busca__nome', texto: p.nome }),
            el('span', { classe: 'busca__meta' + (semEstoque ? ' busca__semestoque' : ''), texto: semEstoque ? 'Sem estoque' : `${p.codigo} · ${formatarQtd(Math.round(p.estoque * 1000), p.id_unidade_medida)} ${p.id_unidade_medida}` }),
            el('span', { classe: 'busca__preco', texto: brl(centavosDoPreco(p.preco)) })
        ]);
        ul.append(li);
    });
    ul.hidden = !produtos.length;
}

function fecharBusca() {
    resultadoBusca = []; indiceBusca = -1;
    $('listaBusca').hidden = true;
}

function moverBusca(delta) {
    if (!resultadoBusca.length) return;
    indiceBusca = (indiceBusca + delta + resultadoBusca.length) % resultadoBusca.length;
    [...$('listaBusca').children].forEach((li, i) => {
        li.setAttribute('aria-selected', String(i === indiceBusca));
        if (i === indiceBusca) li.scrollIntoView({ block: 'nearest' });
    });
}

function escolherResultado(i) {
    const p = resultadoBusca[i];
    if (!p) return;
    const qtd = qtdPendenteBusca;
    fecharBusca();
    if (adicionar(p, qtd)) $('campoEntrada').value = '';
    focarEntrada();
}

function buscaAoDigitar() {
    clearTimeout(temporizadorBusca);
    const { termo, invalida } = interpretar($('campoEntrada').value);
    qtdPendenteBusca = invalida ? 1000 : interpretar($('campoEntrada').value).quantidade;
    // Código de barras / scanner (só dígitos) não abre lista; nomes sim.
    if (invalida || termo.length < 2 || /^\d+$/.test(termo)) { fecharBusca(); return; }
    const minha = ++contadorBusca;
    temporizadorBusca = setTimeout(async () => {
        try {
            const { produtos } = await api(`/caixa/produtos?q=${encodeURIComponent(termo)}`);
            if (minha === contadorBusca) { mostrarBusca(produtos); if (!produtos.length) mensagem(`Nenhum produto encontrado para "${termo}".`, 'erro'); else mensagem(''); }
        } catch (e) { /* mostra no Enter */ }
    }, 250);
}

/* =====================================================
   ITENS DA VENDA
   ===================================================== */
function validarRegras(produto, milesimos) {
    const kg = ehKg(produto.unidade || produto.id_unidade_medida);
    if (!kg && milesimos % 1000 !== 0) return `"${produto.nome}" é vendido por unidade e aceita apenas quantidade inteira.`;
    return '';
}

/* Adiciona (ou soma) um produto. Devolve true se entrou na venda. */
function adicionar(produto, milesimos) {
    const unidade = String(produto.id_unidade_medida || produto.unidade).toUpperCase();
    const estoqueMil = Math.round(Number(produto.estoque) * 1000);

    const erroRegra = validarRegras({ nome: produto.nome, unidade }, milesimos);
    if (erroRegra) { mensagem(erroRegra, 'erro'); return false; }
    if (estoqueMil <= 0) { mensagem(`"${produto.nome}" está sem estoque.`, 'erro'); return false; }

    let item = venda.itens.find((i) => i.codigo === produto.codigo);
    const jaNaVenda = item ? item.milesimos : 0;
    if (jaNaVenda + milesimos > estoqueMil) {
        const resta = Math.max(0, estoqueMil - jaNaVenda);
        mensagem(`Estoque insuficiente para "${produto.nome}". Disponível: ${formatarQtd(estoqueMil, unidade)} ${unidade}; já na venda: ${formatarQtd(jaNaVenda, unidade)}; pode adicionar mais ${formatarQtd(resta, unidade)}.`, 'erro');
        return false;
    }

    if (item) {
        item.milesimos += milesimos;
        item.preco = Number(produto.preco);
        item.estoque = estoqueMil;
    } else {
        item = { codigo: produto.codigo, nome: produto.nome, preco: Number(produto.preco), estoque: estoqueMil, unidade, milesimos };
        venda.itens.push(item);
    }

    mensagem(`${formatarQtd(milesimos, unidade)} ${unidade} × ${produto.nome} adicionado`, 'ok');
    $('ultimoNome').textContent = `${produto.nome} (${formatarQtd(milesimos, unidade)} ${unidade})`;
    $('ultimoValor').textContent = brl(Math.round(centavosDoPreco(produto.preco) * milesimos / 1000));
    $('ultimoItem').hidden = false;
    desenharItens(item.codigo);
    return true;
}

function alterarQuantidade(item, texto, campo) {
    const m = parseQuantidade(texto);
    let erro = '';
    if (m === null) erro = 'Quantidade inválida.';
    else if (validarRegras(item, m)) erro = validarRegras(item, m);
    else if (m > item.estoque) erro = `Estoque insuficiente para "${item.nome}". Disponível: ${formatarQtd(item.estoque, item.unidade)} ${item.unidade}.`;

    if (erro) {
        mensagem(erro, 'erro');
        campo.value = formatarQtd(item.milesimos, item.unidade);
        campo.classList.add('invalido');
        setTimeout(() => campo.classList.remove('invalido'), 1500);
        return;
    }
    item.milesimos = m;
    mensagem('');
    desenharItens();
}

function removerItem(codigo) {
    venda.itens = venda.itens.filter((i) => i.codigo !== codigo);
    mensagem('Item removido.', 'ok');
    if (!venda.itens.length) $('ultimoItem').hidden = true;
    desenharItens();
    focarEntrada();
}

function desenharItens(codigoNovo) {
    const corpo = $('corpoItens');
    corpo.replaceChildren();
    venda.itens.forEach((item, idx) => {
        const campo = el('input', {
            classe: 'qtd-campo', type: 'text', inputmode: ehKg(item.unidade) ? 'decimal' : 'numeric',
            value: formatarQtd(item.milesimos, item.unidade), 'aria-label': `Quantidade de ${item.nome}`
        });
        campo.addEventListener('change', () => alterarQuantidade(item, campo.value, campo));
        campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); campo.blur(); focarEntrada(); } });
        campo.addEventListener('focus', () => campo.select());

        const tr = el('tr', { classe: item.codigo === codigoNovo ? 'novo' : '' }, [
            el('td', { classe: 'c-n', texto: String(idx + 1) }),
            el('td', { classe: 'c-cod', texto: item.codigo }),
            el('td', { texto: item.nome }),
            el('td', { classe: 'c-qtd' }, [campo]),
            el('td', { classe: 'c-un', texto: item.unidade }),
            el('td', { classe: 'c-num', texto: brl(centavosDoPreco(item.preco)) }),
            el('td', { classe: 'c-num', texto: brl(subtotalCent(item)) }),
            el('td', { classe: 'c-acao' }, [el('button', { type: 'button', classe: 'remover', 'aria-label': `Remover ${item.nome}`, title: 'Remover', texto: '✕', onclick: () => removerItem(item.codigo) })])
        ]);
        corpo.append(tr);
    });

    $('vazio').hidden = venda.itens.length > 0;
    $('totalVenda').textContent = brl(totalCent());
    const n = venda.itens.length;
    $('resumoQtd').textContent = `${n} ${n === 1 ? 'item' : 'itens'}`;
    $('botaoFinalizar').disabled = n === 0;
    $('botaoCancelar').disabled = n === 0 && venda.cliente.cpf === CPF_CONSUMIDOR_FINAL;

    const rolagem = document.querySelector('.itens-rolagem');
    if (codigoNovo) rolagem.scrollTop = rolagem.scrollHeight;
}

/* =====================================================
   CLIENTE
   ===================================================== */
function mostrarCliente() {
    const c = venda.cliente;
    $('clienteNome').textContent = c.cpf === CPF_CONSUMIDOR_FINAL
        ? 'Consumidor final · CPF 000.000.000-00'
        : `${c.nome} · CPF ${formatarCpf(c.cpf)}`;
}

function clienteMsg(texto, erro) {
    $('clienteMensagem').textContent = texto || '';
    $('clienteMensagem').className = `cliente__mensagem ${erro ? 'erro' : ''}`;
}

function usarConsumidorFinal() {
    venda.cliente = { cpf: CPF_CONSUMIDOR_FINAL, nome: 'Consumidor final', confirmado: true };
    $('campoCpf').value = '';
    clienteMsg('');
    mostrarCliente();
    desenharItens();
}

async function buscarCliente() {
    const cpf = $('campoCpf').value.replace(/\D/g, '');
    if (!cpf) { usarConsumidorFinal(); return true; }
    if (cpf.length !== 11) { clienteMsg('O CPF deve ter 11 dígitos.', true); return false; }
    try {
        const { cliente } = await api(`/caixa/clientes/${cpf}`);
        venda.cliente = { cpf: cliente.cpf, nome: cliente.nome, confirmado: true };
        clienteMsg('Cliente identificado.');
        mostrarCliente();
        desenharItens();
        return true;
    } catch (erro) {
        clienteMsg(erro.status === 404 ? 'CPF não cadastrado. Informe outro CPF ou siga como consumidor final.' : erro.message, true);
        return false;
    }
}

/* =====================================================
   FINALIZAR: revalida, escolhe pagamento
   ===================================================== */
async function sincronizarItens() {
    // Relê preço e estoque de cada produto antes de cobrar.
    const problemas = [];
    for (const item of venda.itens) {
        try {
            const { produto } = await api(`/caixa/produtos/${item.codigo}`);
            const preco = Number(produto.preco);
            if (preco !== item.preco) { problemas.push(`Preço de "${item.nome}" atualizado para ${brl(centavosDoPreco(preco))}.`); item.preco = preco; }
            item.estoque = Math.round(Number(produto.estoque) * 1000);
            if (item.milesimos > item.estoque) {
                problemas.push(`Estoque insuficiente para "${item.nome}". Disponível: ${formatarQtd(item.estoque, item.unidade)} ${item.unidade}.`);
            }
        } catch (erro) {
            problemas.push(erro.status === 404 ? `"${item.nome}" não existe mais no cadastro.` : erro.message);
        }
    }
    desenharItens();
    return problemas;
}

async function abrirPagamento() {
    if (!venda.itens.length || venda.enviando) return;
    $('botaoFinalizar').disabled = true;
    try {
        if (!(await buscarClienteSeNecessario())) return;
        const problemas = await sincronizarItens();
        if (problemas.length) { mensagem(problemas.join(' '), 'erro'); return; }
        prepararPagamento();
        $('dialogoPagamento').showModal();
    } finally {
        $('botaoFinalizar').disabled = venda.itens.length === 0;
    }
}

async function buscarClienteSeNecessario() {
    const digitado = $('campoCpf').value.replace(/\D/g, '');
    if (digitado && digitado !== venda.cliente.cpf) return buscarCliente();
    if (!digitado && venda.cliente.cpf !== CPF_CONSUMIDOR_FINAL) return true;
    return true;
}

const pag = { forma: '', totalCent: 0 };

function prepararPagamento() {
    pag.forma = '';
    pag.totalCent = totalCent();
    $('formPagamento').reset();
    $('campoRecebido').value = '';
    $('blocoDinheiro').hidden = true;
    $('pagErro').hidden = true;
    $('pagTotal').textContent = brl(pag.totalCent);
    $('pagCliente').textContent = venda.cliente.cpf === CPF_CONSUMIDOR_FINAL
        ? 'Cliente: consumidor final (CPF 000.000.000-00)'
        : `Cliente: ${venda.cliente.nome} (CPF ${formatarCpf(venda.cliente.cpf)})`;

    const rapidos = $('valoresRapidos');
    rapidos.replaceChildren();
    const sugestoes = new Set([pag.totalCent]);
    [500, 1000, 5000, 10000, 20000].forEach((passo) => sugestoes.add(Math.ceil(pag.totalCent / passo) * passo));
    [...sugestoes].sort((a, b) => a - b).slice(0, 5).forEach((valor, i) => {
        rapidos.append(el('button', {
            type: 'button', texto: i === 0 ? `Exato ${brl(valor)}` : brl(valor),
            onclick: () => { $('campoRecebido').value = (valor / 100).toFixed(2).replace('.', ','); atualizarPagamento(); }
        }));
    });
    atualizarPagamento();
}

function atualizarPagamento() {
    const total = pag.totalCent;
    const dinheiro = pag.forma === 'DINHEIRO';
    $('blocoDinheiro').hidden = !dinheiro;
    $('pagAPagar').textContent = brl(total);

    let recebido = null; let restante = 0; let troco = 0; let ok = false;
    if (!pag.forma) {
        $('pagRecebido').textContent = '—'; $('pagRestante').textContent = '—';
    } else if (dinheiro) {
        recebido = parseDinheiro($('campoRecebido').value);
        const r = recebido === null ? 0 : recebido;
        restante = Math.max(0, total - r);
        troco = Math.max(0, r - total);
        ok = recebido !== null && recebido >= total;
        $('pagRecebido').textContent = recebido === null ? '—' : brl(recebido);
        $('pagRestante').textContent = brl(recebido === null ? total : restante);
    } else {
        recebido = total; ok = true;
        $('pagRecebido').textContent = brl(total);
        $('pagRestante').textContent = brl(0);
    }
    $('pagTroco').textContent = brl(troco);
    $('pagRestante').parentElement.classList.toggle('falta', pag.forma && !ok);
    $('pagConfirmar').disabled = !ok || venda.enviando;
    return { recebido, troco, ok };
}

async function confirmarVenda(e) {
    e.preventDefault();
    if (venda.enviando) return;
    const { recebido, ok } = atualizarPagamento();
    if (!ok) return;

    venda.enviando = true;
    $('pagConfirmar').disabled = true;
    $('pagConfirmar').textContent = 'Registrando…';
    $('pagErro').hidden = true;

    try {
        const dados = await api('/caixa/vendas', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                itens: venda.itens.map((i) => ({ codigo: i.codigo, quantidade: i.milesimos / 1000 })),
                cpf_cliente: venda.cliente.cpf,
                forma_pagamento: pag.forma,
                valor_recebido: pag.forma === 'DINHEIRO' ? recebido / 100 : undefined,
                chave_venda: venda.chave
            })
        });
        $('dialogoPagamento').close();
        mostrarConclusao(dados);
    } catch (erro) {
        $('pagErro').textContent = erro.message;
        $('pagErro').hidden = false;
        if (erro.status === 409 || erro.status === 404) {
            const problemas = await sincronizarItens();
            if (problemas.length) mensagem(problemas.join(' '), 'erro');
        }
    } finally {
        venda.enviando = false;
        $('pagConfirmar').textContent = 'Confirmar venda';
        atualizarPagamento();
    }
}

/* =====================================================
   CONCLUSÃO E COMPROVANTE
   ===================================================== */
function mostrarConclusao(dados) {
    venda.concluida = true;
    const v = dados.venda;
    $('conclusaoSub').textContent = `Venda nº ${v.id} · ${new Date(v.data).toLocaleString('pt-BR')}`;
    $('conclTotal').textContent = brl(Math.round(v.total * 100));
    $('conclForma').textContent = NOMES_FORMA[v.forma_pagamento] || v.forma_pagamento;
    $('conclRecebido').textContent = brl(Math.round(v.valor_recebido * 100));
    $('conclTroco').textContent = brl(Math.round(v.troco * 100));

    const corpo = $('conclItens');
    corpo.replaceChildren();
    dados.itens.forEach((i) => corpo.append(el('tr', null, [
        el('td', { texto: i.nome }),
        el('td', { classe: 'c-num', texto: `${formatarQtd(Math.round(i.quantidade * 1000), i.unidade)} ${i.unidade}` }),
        el('td', { classe: 'c-num', texto: brl(Math.round(i.subtotal * 100)) })
    ])));

    montarComprovante(dados);
    $('telaVenda').hidden = true;
    $('telaConclusao').hidden = false;
    $('avisoImpressao').hidden = false;
    $('avisoImpressao').textContent = 'O comprovante é enviado para impressão automaticamente. Se a janela de impressão não abrir (bloqueio do navegador), use "Imprimir comprovante".';
    window.scrollTo(0, 0);

    // Impressão automática (o navegador pode exigir confirmação na janela de impressão).
    setTimeout(() => { try { window.print(); } catch (e) { /* use o botão */ } }, 350);
}

function montarComprovante(dados) {
    const { estabelecimento: est, venda: v, itens } = dados;
    const linha = (esq, dir, classe) => el('div', { classe: `linha ${classe || ''}` }, [el('span', { texto: esq }), el('span', { texto: dir })]);
    const raiz = $('comprovante');
    raiz.replaceChildren(
        el('h1', { texto: est.nome }),
        ...(est.cnpj ? [el('div', { classe: 'centro', texto: `CNPJ ${est.cnpj}` })] : []),
        ...(est.endereco ? [el('div', { classe: 'centro', texto: est.endereco })] : []),
        el('hr'),
        el('div', { classe: 'centro forte', texto: 'COMPROVANTE DE VENDA' }),
        el('div', { classe: 'centro', texto: 'Não é documento fiscal' }),
        el('hr'),
        linha('Venda nº', String(v.id)),
        linha('Data/hora', new Date(v.data).toLocaleString('pt-BR')),
        linha('Operador', v.operador.nome || '—'),
        el('div', { texto: v.consumidor_final ? 'Cliente: Consumidor final' : `Cliente: ${v.cliente.nome}` }),
        el('div', { texto: `${v.consumidor_final ? 'CPF do consumidor final' : 'CPF'}: ${formatarCpf(v.cliente.cpf)}` }),
        el('hr'),
        (() => {
            const t = el('table');
            t.append(el('thead', null, [el('tr', null, [el('th', { texto: 'Produto' }), el('th', { classe: 'dir', texto: 'Subtotal' })])]));
            const tb = el('tbody');
            itens.forEach((i) => {
                tb.append(el('tr', null, [el('td', { colspan: '2', texto: `${i.codigo} ${i.nome}` })]));
                tb.append(el('tr', null, [
                    el('td', { texto: `${formatarQtd(Math.round(i.quantidade * 1000), i.unidade)} ${i.unidade} x ${brl(Math.round(i.preco_unitario * 100))}` }),
                    el('td', { classe: 'dir', texto: brl(Math.round(i.subtotal * 100)) })
                ]));
            });
            t.append(tb);
            return t;
        })(),
        el('hr'),
        linha('TOTAL', brl(Math.round(v.total * 100)), 'forte'),
        linha('Pagamento', NOMES_FORMA[v.forma_pagamento] || v.forma_pagamento),
        linha('Valor recebido', brl(Math.round(v.valor_recebido * 100))),
        linha('Troco', brl(Math.round(v.troco * 100))),
        el('hr'),
        el('div', { classe: 'centro', texto: 'Obrigado pela preferência!' })
    );
}

function novaVenda() {
    venda.itens = [];
    venda.cliente = { cpf: CPF_CONSUMIDOR_FINAL, nome: 'Consumidor final', confirmado: true };
    venda.chave = novaChave();
    venda.concluida = false;
    venda.enviando = false;
    $('comprovante').replaceChildren();
    $('campoEntrada').value = '';
    $('campoCpf').value = '';
    $('ultimoItem').hidden = true;
    clienteMsg(''); mensagem('');
    fecharBusca();
    mostrarCliente();
    desenharItens();
    $('telaConclusao').hidden = true;
    $('telaVenda').hidden = false;
    focarEntrada();
}

/* =====================================================
   CANCELAR VENDA EM ANDAMENTO (somente limpa a tela)
   ===================================================== */
function pedirCancelamento() {
    if (venda.concluida) return;
    if (!venda.itens.length && venda.cliente.cpf === CPF_CONSUMIDOR_FINAL) return;
    $('dialogoCancelar').showModal();
}

function confirmarCancelamento() {
    $('dialogoCancelar').close();
    novaVenda();
    mensagem('Venda cancelada.', 'ok');
}

/* =====================================================
   SESSÃO / CABEÇALHO
   ===================================================== */
async function carregarSessao() {
    try {
        const { sessao: s } = await api('/auth/minha-sessao');
        if (!s || (s.tipo_acesso !== 'CAIXA' && s.tipo_acesso !== 'GERENTE')) {
            window.location.replace('../login/login.html');
            return false;
        }
        sessao = s;
        $('operadorNome').textContent = s.nome_pessoa;
        $('linkMenuGerente').hidden = s.tipo_acesso !== 'GERENTE';
        // Operador que também é cliente pode alternar para a loja (gerente usa o menu).
        $('botaoTrocarCliente').hidden = !(s.tipo_acesso === 'CAIXA' && s.eh_cliente === true);
        return true;
    } catch (e) {
        return false;
    }
}

function relogio() {
    $('relogio').textContent = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

async function trocarParaCliente() {
    if (venda.itens.length && !venda.concluida && !window.confirm('Há uma venda em andamento. Sair do caixa mesmo assim?')) return;
    const botao = $('botaoTrocarCliente');
    botao.disabled = true;
    try {
        await api('/auth/trocar-acesso', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tipoAcesso: 'CLIENTE' })
        });
        venda.itens = [];   // evita o aviso de "sair da página"
        window.location.replace('../visaoCliente/loja/loja.html');
    } catch (erro) {
        botao.disabled = false;
        mensagem(erro.message, 'erro');
    }
}

async function sair() {
    if (venda.itens.length && !venda.concluida && !window.confirm('Há uma venda em andamento. Sair mesmo assim?')) return;
    try { await fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'include' }); } catch (e) { /* segue */ }
    window.location.replace('../login/login.html');
}

/* =====================================================
   EVENTOS
   ===================================================== */
function configurar() {
    $('formEntrada').addEventListener('submit', (e) => { e.preventDefault(); processarEntrada(); });
    $('campoEntrada').addEventListener('input', (e) => { acompanharDigitacao(e); buscaAoDigitar(); });
    $('campoEntrada').addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); moverBusca(1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); moverBusca(-1); }
        else if (e.key === 'Escape') { fecharBusca(); }
    });
    document.addEventListener('click', (e) => { if (!e.target.closest('.entrada')) fecharBusca(); });

    $('campoCpf').addEventListener('input', (e) => { e.target.value = formatarCpf(e.target.value); });
    $('campoCpf').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); buscarCliente().then(focarEntrada); } });
    $('botaoBuscarCliente').addEventListener('click', () => buscarCliente());
    $('botaoConsumidorFinal').addEventListener('click', () => { usarConsumidorFinal(); focarEntrada(); });

    $('botaoFinalizar').addEventListener('click', abrirPagamento);
    $('botaoCancelar').addEventListener('click', pedirCancelamento);
    $('cancelarNao').addEventListener('click', () => { $('dialogoCancelar').close(); focarEntrada(); });
    $('cancelarSim').addEventListener('click', confirmarCancelamento);

    $('formPagamento').addEventListener('submit', confirmarVenda);
    $('formPagamento').addEventListener('change', (e) => {
        if (e.target.name === 'forma') { pag.forma = e.target.value; atualizarPagamento(); if (pag.forma === 'DINHEIRO') $('campoRecebido').focus(); }
    });
    $('campoRecebido').addEventListener('input', atualizarPagamento);
    $('pagVoltar').addEventListener('click', () => { $('dialogoPagamento').close(); focarEntrada(); });
    $('dialogoPagamento').addEventListener('close', () => { if (!venda.concluida) focarEntrada(); });

    $('botaoImprimir').addEventListener('click', () => window.print());
    $('botaoNovaVenda').addEventListener('click', novaVenda);
    $('botaoSair').addEventListener('click', sair);
    $('botaoTrocarCliente').addEventListener('click', trocarParaCliente);

    document.addEventListener('keydown', (e) => {
        const dialogoAberto = document.querySelector('dialog[open]');
        if (e.key === 'F2') { e.preventDefault(); if (!dialogoAberto && !venda.concluida) abrirPagamento(); }
        else if (e.key === 'F4') { e.preventDefault(); if (!dialogoAberto) pedirCancelamento(); }
    });

    window.addEventListener('beforeunload', (e) => {
        if (venda.itens.length && !venda.concluida) { e.preventDefault(); e.returnValue = ''; }
    });
}

async function iniciar() {
    configurar();
    relogio();
    setInterval(relogio, 20000);
    mostrarCliente();
    desenharItens();
    if (await carregarSessao()) focarEntrada();
}

document.addEventListener('DOMContentLoaded', iniciar);
