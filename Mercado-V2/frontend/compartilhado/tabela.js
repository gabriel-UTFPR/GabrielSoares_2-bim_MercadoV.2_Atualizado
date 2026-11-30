/* =====================================================
   Mercado V.2 - Listagem moderna reutilizável para os CRUDs
   Pesquisa por texto, filtros, ordenação por coluna e paginação (10/25/50/100).
   Tudo roda sobre o array recebido; pesquisa, filtros e ordenação
   continuam valendo ao trocar de página.

   MercadoTabela.criar({
       container,                       // elemento onde a listagem é montada
       titulo, textoVazio,
       busca: { rotulo, placeholder, campos: ['nome', ...] | (linha) => 'texto' },
       filtros: [{ id, rotulo, tipo: 'select'|'numero-min'|'numero-max',
                   opcoes: [{valor, texto}], testar: (linha, valor) => boolean }],
       colunas: [{ titulo, chave, classe, ordenar: true|(linha)=>valor, render: (linha)=>Node|string }],
       acoes: [{ texto, classe, aoClicar: (linha)=>void }],   // coluna de ações (opcional)
       ordenacao: { coluna: 0, direcao: 'asc' },
       porPagina: 10
   }) -> { definirDados(lista), definirOpcoesFiltro(id, opcoes) }
   ===================================================== */
(function () {
    'use strict';

    const OPCOES_PAGINA = [10, 25, 50, 100];

    function semAcento(t) {
        return String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    }

    function el(tag, props, filhos) {
        const e = document.createElement(tag);
        if (props) {
            Object.entries(props).forEach(([k, v]) => {
                if (v === undefined || v === null) return;
                if (k === 'classe') e.className = v;
                else if (k === 'texto') e.textContent = v;
                else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
                else e.setAttribute(k, v);
            });
        }
        (filhos || []).forEach((f) => e.append(f));
        return e;
    }

    let contador = 0;

    function criar(config) {
        const id = `tab${++contador}`;
        const estado = {
            dados: [],
            busca: '',
            filtros: {},
            ordem: config.ordenacao ? { ...config.ordenacao } : { coluna: null, direcao: 'asc' },
            pagina: 1,
            porPagina: config.porPagina || 10
        };

        const raiz = el('section', { classe: 'crud-lista' });
        const cartao = el('div', { classe: 'crud-lista__cartao m-cartao' });
        raiz.append(cartao);
        config.container.replaceChildren(raiz);

        /* ---------- topo ---------- */
        const contagem = el('span', { classe: 'crud-lista__contagem', 'aria-live': 'polite' });
        const topo = el('div', { classe: 'crud-lista__topo' }, [
            el('h3', { classe: 'crud-lista__titulo', texto: config.titulo || 'Registros' }),
            contagem
        ]);

        /* ---------- filtros ---------- */
        const barra = el('div', { classe: 'crud-filtros', role: 'search' });
        const refs = {};

        if (config.busca) {
            const entrada = el('input', {
                type: 'search', id: `${id}-busca`, autocomplete: 'off',
                placeholder: config.busca.placeholder || 'Pesquisar…'
            });
            entrada.addEventListener('input', () => {
                estado.busca = entrada.value;
                estado.pagina = 1;
                desenhar();
            });
            refs.busca = entrada;
            barra.append(el('div', { classe: 'crud-filtros__campo crud-filtros__campo--busca' }, [
                el('label', { for: `${id}-busca`, texto: config.busca.rotulo || 'Pesquisar' }),
                entrada
            ]));
        }

        (config.filtros || []).forEach((f) => {
            const campoId = `${id}-f-${f.id}`;
            let controle;
            if (f.tipo === 'select') {
                controle = el('select', { id: campoId });
                preencherSelect(controle, f.opcoes || [], f.textoTodos || 'Todos');
            } else {
                controle = el('input', {
                    id: campoId, type: 'number', min: '0', step: f.passo || '0.01',
                    inputmode: 'decimal', placeholder: f.placeholder || ''
                });
            }
            const aoMudar = () => {
                estado.filtros[f.id] = controle.value;
                estado.pagina = 1;
                desenhar();
            };
            controle.addEventListener(f.tipo === 'select' ? 'change' : 'input', aoMudar);
            refs[f.id] = controle;
            barra.append(el('div', { classe: 'crud-filtros__campo' }, [
                el('label', { for: campoId, texto: f.rotulo }),
                controle
            ]));
        });

        const limpar = el('button', {
            type: 'button', classe: 'm-botao m-botao--secundario m-botao--pequeno', texto: 'Limpar filtros',
            onclick: () => {
                estado.busca = '';
                estado.filtros = {};
                estado.pagina = 1;
                Object.values(refs).forEach((c) => { c.value = ''; });
                desenhar();
            }
        });
        if (config.busca || (config.filtros || []).length) {
            barra.append(el('div', { classe: 'crud-filtros__campo' }, [limpar]));
        }

        /* ---------- tabela ---------- */
        const tabela = el('table', { classe: 'crud-tabela' });
        const cabeca = el('thead');
        const corpo = el('tbody');
        tabela.append(cabeca, corpo);
        const rolagem = el('div', { classe: 'crud-tabela-rolagem' }, [tabela]);

        /* ---------- paginação ---------- */
        const infoPag = el('span');
        const seletor = el('select', { id: `${id}-pp`, 'aria-label': 'Registros por página' });
        OPCOES_PAGINA.forEach((n) => seletor.append(el('option', { value: n, texto: `${n} por página` })));
        seletor.value = String(estado.porPagina);
        seletor.addEventListener('change', () => {
            estado.porPagina = Number(seletor.value);
            estado.pagina = 1;
            desenhar();
        });
        const anterior = el('button', { type: 'button', classe: 'm-botao m-botao--secundario m-botao--pequeno', texto: '‹ Anterior', onclick: () => { estado.pagina--; desenhar(); } });
        const proxima = el('button', { type: 'button', classe: 'm-botao m-botao--secundario m-botao--pequeno', texto: 'Próxima ›', onclick: () => { estado.pagina++; desenhar(); } });
        const rodape = el('div', { classe: 'crud-paginacao' }, [
            infoPag,
            el('div', { classe: 'crud-paginacao__botoes' }, [seletor, anterior, proxima])
        ]);

        cartao.append(topo, barra, rolagem, rodape);

        /* ---------- cabeçalho ---------- */
        const colunas = config.colunas;
        const temAcoes = (config.acoes || []).length > 0;

        function desenharCabeca() {
            const tr = el('tr');
            colunas.forEach((c, i) => {
                const th = el('th', { scope: 'col', texto: c.titulo });
                if (c.classe) th.classList.add(c.classe);
                if (c.ordenar) {
                    th.setAttribute('data-ordenar', '');
                    th.tabIndex = 0;
                    const ativo = estado.ordem.coluna === i;
                    th.setAttribute('aria-sort', ativo ? (estado.ordem.direcao === 'asc' ? 'ascending' : 'descending') : 'none');
                    const alternar = () => {
                        if (estado.ordem.coluna === i) estado.ordem.direcao = estado.ordem.direcao === 'asc' ? 'desc' : 'asc';
                        else estado.ordem = { coluna: i, direcao: 'asc' };
                        estado.pagina = 1;
                        desenhar();
                    };
                    th.addEventListener('click', alternar);
                    th.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alternar(); } });
                }
                tr.append(th);
            });
            if (temAcoes) tr.append(el('th', { scope: 'col', classe: 'col-acoes', texto: 'Ações' }));
            cabeca.replaceChildren(tr);
        }

        /* ---------- filtragem e ordenação ---------- */
        function valorBusca(linha) {
            const b = config.busca;
            if (!b) return '';
            if (typeof b.campos === 'function') return b.campos(linha);
            return (b.campos || []).map((k) => linha[k]).join(' ');
        }

        function filtrados() {
            const termos = semAcento(estado.busca).split(/\s+/).filter(Boolean);
            let lista = estado.dados.filter((linha) => {
                if (termos.length) {
                    const alvo = semAcento(valorBusca(linha));
                    if (!termos.every((t) => alvo.includes(t))) return false;
                }
                return (config.filtros || []).every((f) => {
                    const v = estado.filtros[f.id];
                    return v === undefined || v === '' || f.testar(linha, v);
                });
            });

            const col = colunas[estado.ordem.coluna];
            if (col && col.ordenar) {
                const ler = typeof col.ordenar === 'function' ? col.ordenar : (l) => l[col.chave];
                const dir = estado.ordem.direcao === 'asc' ? 1 : -1;
                lista = lista.slice().sort((a, b) => {
                    const x = ler(a), y = ler(b);
                    if (typeof x === 'number' && typeof y === 'number') return (x - y) * dir;
                    return String(x ?? '').localeCompare(String(y ?? ''), 'pt-BR', { numeric: true, sensitivity: 'base' }) * dir;
                });
            }
            return lista;
        }

        /* ---------- desenho ---------- */
        function desenhar() {
            desenharCabeca();
            const lista = filtrados();
            const total = lista.length;
            const paginas = Math.max(1, Math.ceil(total / estado.porPagina));
            if (estado.pagina > paginas) estado.pagina = paginas;
            if (estado.pagina < 1) estado.pagina = 1;

            const inicio = (estado.pagina - 1) * estado.porPagina;
            const fatia = lista.slice(inicio, inicio + estado.porPagina);

            corpo.replaceChildren();
            if (!fatia.length) {
                const filtrando = estado.busca || Object.values(estado.filtros).some((v) => v !== '' && v !== undefined);
                const td = el('td', {
                    colspan: colunas.length + (temAcoes ? 1 : 0), classe: 'crud-vazio',
                    texto: filtrando ? 'Nenhum registro corresponde à pesquisa ou aos filtros.' : (config.textoVazio || 'Nenhum registro cadastrado.')
                });
                corpo.append(el('tr', null, [td]));
            }

            fatia.forEach((linha) => {
                const tr = el('tr');
                colunas.forEach((c) => {
                    const td = el('td');
                    if (c.classe) td.className = c.classe;
                    const conteudo = c.render ? c.render(linha) : linha[c.chave];
                    if (conteudo instanceof Node) td.append(conteudo);
                    else td.textContent = conteudo ?? '';
                    tr.append(td);
                });
                if (temAcoes) {
                    const td = el('td', { classe: 'col-acoes' });
                    config.acoes.forEach((a) => {
                        td.append(el('button', {
                            type: 'button', classe: `m-botao m-botao--pequeno ${a.classe || 'm-botao--secundario'}`,
                            texto: a.texto, onclick: () => a.aoClicar(linha)
                        }));
                    });
                    tr.append(td);
                }
                corpo.append(tr);
            });

            contagem.textContent = total === estado.dados.length
                ? `${total} registro${total === 1 ? '' : 's'}`
                : `${total} de ${estado.dados.length} registros`;
            infoPag.textContent = total
                ? `Mostrando ${inicio + 1}–${inicio + fatia.length} de ${total} · página ${estado.pagina} de ${paginas}`
                : 'Nenhum registro';
            anterior.disabled = estado.pagina <= 1;
            proxima.disabled = estado.pagina >= paginas;
        }

        function preencherSelect(select, opcoes, textoTodos) {
            const atual = select.value;
            select.replaceChildren(el('option', { value: '', texto: textoTodos }));
            opcoes.forEach((o) => select.append(el('option', { value: String(o.valor), texto: o.texto })));
            select.value = atual;
        }

        desenhar();

        return {
            definirDados(lista) { estado.dados = Array.isArray(lista) ? lista : []; desenhar(); },
            definirOpcoesFiltro(idFiltro, opcoes) {
                const f = (config.filtros || []).find((x) => x.id === idFiltro);
                if (f && refs[idFiltro]) { f.opcoes = opcoes; preencherSelect(refs[idFiltro], opcoes, f.textoTodos || 'Todos'); }
            },
            mostrarMensagem(texto) {
                estado.dados = [];
                desenhar();
                corpo.replaceChildren(el('tr', null, [el('td', { colspan: colunas.length + (temAcoes ? 1 : 0), classe: 'crud-vazio', texto })]));
            }
        };
    }

    window.MercadoTabela = { criar };
})();
