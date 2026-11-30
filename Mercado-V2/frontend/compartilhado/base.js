/* =====================================================
   Mercado V.2 - Base compartilhada (carregar em TODAS as páginas)
   - Define o endereço da API (mesma origem quando servido pelo Express)
   - Envia os cookies de sessão em todas as chamadas à API
   - Migra o carrinho salvo no formato antigo (id_produto/descricao)
   ===================================================== */
(function () {
    'use strict';

    // Servido pelo Express (porta 3001): mesma origem. Live Server (5500): aponta para o backend.
    const porta = window.location.port;
    const origemApi = (porta === '5500' || window.location.protocol === 'file:')
        ? 'http://127.0.0.1:3001'
        : window.location.origin;

    window.MERCADO_API = origemApi;

    // Todas as chamadas ao backend enviam o cookie de sessão.
    const fetchOriginal = window.fetch.bind(window);
    window.fetch = function (entrada, opcoes) {
        const url = typeof entrada === 'string' ? entrada : (entrada && entrada.url) || '';
        const ehApi = url.startsWith(origemApi) ||
            url.startsWith('http://127.0.0.1:3001') ||
            url.startsWith('http://localhost:3001') ||
            url.startsWith('/');

        if (ehApi && !(opcoes && opcoes.credentials)) {
            opcoes = Object.assign({}, opcoes, { credentials: 'include' });
        }
        return fetchOriginal(entrada, opcoes);
    };

    // Carrinho antigo: { id_produto, descricao } -> { codigo, nome }
    try {
        const chave = 'mercadoV2_carrinho';
        const bruto = localStorage.getItem(chave);
        if (bruto) {
            const lista = JSON.parse(bruto);
            if (Array.isArray(lista) && lista.some((i) => i && i.id_produto !== undefined)) {
                const novo = lista.map((i) => {
                    if (!i || i.id_produto === undefined) return i;
                    const { id_produto, descricao, ...resto } = i;
                    return { ...resto, codigo: id_produto, nome: i.nome ?? descricao ?? '' };
                });
                localStorage.setItem(chave, JSON.stringify(novo));
            }
        }
    } catch (erro) { /* carrinho inválido é ignorado */ }

    // Utilitários simples para evitar XSS ao montar HTML.
    window.MercadoUtil = {
        escaparHtml(texto) {
            return String(texto ?? '').replace(/[&<>"']/g, (c) => ({
                '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
            }[c]));
        },
        moeda(valor) {
            return Number(valor || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
        },
        quantidade(valor, unidade) {
            const n = Number(valor || 0);
            return String(unidade || '').toUpperCase() === 'KG'
                ? n.toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 })
                : String(Math.round(n));
        }
    };
})();
