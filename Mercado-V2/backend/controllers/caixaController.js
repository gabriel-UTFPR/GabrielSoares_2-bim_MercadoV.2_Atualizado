'use strict';

/* =====================================================
   Caixa físico - rotas protegidas por autenticarUsuario + autorizarCaixa.
   A venda é registrada numa única transação:
   - produtos travados com FOR UPDATE (vendas simultâneas esperam na fila)
   - preço, nome e unidade vêm do banco, nunca do navegador
   - o estoque é baixado pelo gatilho do PostgreSQL ao virar PAGO
     (que valida o estoque de novo, sem permitir estoque negativo)
   Cancelar uma venda em andamento NÃO chega ao servidor: nada foi registrado.
   ===================================================== */

const { query, pool } = require('../database');
const estabelecimento = require('../config/estabelecimento');

const CPF_CONSUMIDOR_FINAL = '00000000000';
const FORMAS_PAGAMENTO = ['PIX', 'CREDITO', 'DEBITO', 'DINHEIRO', 'VALE_REFEICAO'];
const MAX_ITENS = 200;

class ErroNegocio extends Error {
    constructor(mensagem, status = 400) {
        super(mensagem);
        this.status = status;
    }
}

const centavos = (valor) => Math.round(Number(valor) * 100);

function soDigitos(valor) {
    return String(valor ?? '').replace(/\D/g, '');
}

/* ---------- busca de produtos ---------- */
const COLUNAS_PRODUTO = `
    p.codigo::TEXT AS codigo, p.nome, p.preco, p.estoque, p.id_unidade_medida
`;

function formatarProduto(l) {
    return {
        codigo: l.codigo,
        nome: l.nome,
        preco: Number(l.preco),
        estoque: Number(l.estoque),
        id_unidade_medida: String(l.id_unidade_medida || '').trim().toUpperCase()
    };
}

// GET /caixa/produtos?q=texto  (nome ou código)
exports.buscarProdutos = async (req, res) => {
    try {
        const termo = String(req.query.q || '').trim().slice(0, 60);
        if (termo.length < 1) {
            return res.json({ sucesso: true, produtos: [] });
        }

        const curinga = `%${termo.replace(/[\\%_]/g, '\\$&')}%`;
        const codigo = /^\d{1,18}$/.test(termo) ? termo : null;

        const r = await query(`
            SELECT ${COLUNAS_PRODUTO}
            FROM public.produto p
            WHERE p.nome ILIKE $1
               OR ($2::BIGINT IS NOT NULL AND p.codigo = $2::BIGINT)
            ORDER BY (p.codigo = $2::BIGINT) DESC NULLS LAST, p.nome
            LIMIT 30
        `, [curinga, codigo]);

        return res.json({ sucesso: true, produtos: r.rows.map(formatarProduto) });
    } catch (erro) {
        console.error('Erro na busca do caixa:', erro);
        return res.status(500).json({ sucesso: false, mensagem: 'Erro ao buscar produtos.' });
    }
};

// GET /caixa/produtos/:codigo  (código de barras digitado ou lido por scanner)
exports.obterProduto = async (req, res) => {
    try {
        const codigo = String(req.params.codigo || '').trim();
        if (!/^\d{1,18}$/.test(codigo)) {
            return res.status(400).json({ sucesso: false, mensagem: 'Código inválido.' });
        }

        const r = await query(`SELECT ${COLUNAS_PRODUTO} FROM public.produto p WHERE p.codigo = $1`, [codigo]);
        if (!r.rows.length) {
            return res.status(404).json({ sucesso: false, mensagem: 'Produto não encontrado.' });
        }

        return res.json({ sucesso: true, produto: formatarProduto(r.rows[0]) });
    } catch (erro) {
        console.error('Erro ao consultar produto no caixa:', erro);
        return res.status(500).json({ sucesso: false, mensagem: 'Erro ao consultar produto.' });
    }
};

/* ---------- cliente ---------- */
// GET /caixa/clientes/:cpf
exports.obterCliente = async (req, res) => {
    try {
        const cpf = soDigitos(req.params.cpf);
        if (!/^\d{11}$/.test(cpf)) {
            return res.status(400).json({ sucesso: false, mensagem: 'Informe um CPF com 11 dígitos.' });
        }

        const r = await query(`
            SELECT pe.cpf_pessoa, pe.nome_pessoa
            FROM public.cliente c
            JOIN public.pessoa pe ON pe.cpf_pessoa = c.pessoa_cpf_pessoa
            WHERE c.pessoa_cpf_pessoa = $1
        `, [cpf]);

        if (!r.rows.length) {
            return res.status(404).json({ sucesso: false, mensagem: 'Cliente não encontrado. É possível iniciar o cadastro.' });
        }

        return res.json({
            sucesso: true,
            cliente: { cpf: r.rows[0].cpf_pessoa, nome: r.rows[0].nome_pessoa, consumidor_final: cpf === CPF_CONSUMIDOR_FINAL }
        });
    } catch (erro) {
        console.error('Erro ao consultar cliente no caixa:', erro);
        return res.status(500).json({ sucesso: false, mensagem: 'Erro ao consultar cliente.' });
    }
};

/* ---------- validação dos itens ---------- */
function validarItens(itens) {
    if (!Array.isArray(itens) || itens.length === 0) {
        throw new ErroNegocio('A venda não possui produtos.');
    }
    if (itens.length > MAX_ITENS) {
        throw new ErroNegocio(`A venda pode ter no máximo ${MAX_ITENS} itens.`);
    }

    const somados = new Map();
    for (const item of itens) {
        const codigo = String(item && item.codigo !== undefined ? item.codigo : '').trim();
        const quantidade = Number(item && item.quantidade);

        if (!/^\d{1,18}$/.test(codigo)) {
            throw new ErroNegocio('Um dos produtos possui código inválido.');
        }
        if (!Number.isFinite(quantidade) || quantidade <= 0 || quantidade > 999999 ||
            Math.abs(quantidade * 1000 - Math.round(quantidade * 1000)) > 1e-6) {
            throw new ErroNegocio('Uma das quantidades informadas é inválida.');
        }

        // Mesmo produto repetido: soma as quantidades (em milésimos, sem erro de ponto flutuante).
        somados.set(codigo, (somados.get(codigo) || 0) + Math.round(quantidade * 1000));
    }

    return Array.from(somados, ([codigo, milesimos]) => ({ codigo, quantidade: milesimos / 1000 }));
}

/* ---------- resumo / comprovante ---------- */
async function montarResumo(executar, idPedido) {
    const pedido = await executar(`
        SELECT
            p.id_pedido, p.data_pedido, p.forma_pagamento, p.valor_total,
            p.valor_recebido, p.valor_troco, p.status_pedido,
            p.cliente_cpf, cli.nome_pessoa AS cliente_nome,
            p.operador_cpf, op.nome_pessoa AS operador_nome
        FROM public.pedido p
        JOIN public.pessoa cli ON cli.cpf_pessoa = p.cliente_cpf
        LEFT JOIN public.pessoa op ON op.cpf_pessoa = p.operador_cpf
        WHERE p.id_pedido = $1 AND p.origem = 'CAIXA'
    `, [idPedido]);

    if (!pedido.rows.length) return null;
    const p = pedido.rows[0];

    const itens = await executar(`
        SELECT ip.produto_id::TEXT AS codigo, ip.descricao_produto AS nome, ip.quantidade, ip.preco_unitario,
               COALESCE(pr.id_unidade_medida, 'UN') AS unidade
        FROM public.item_pedido ip
        LEFT JOIN public.produto pr ON pr.codigo = ip.produto_id
        WHERE ip.pedido_id = $1
        ORDER BY ip.id_item_pedido
    `, [idPedido]);

    return {
        estabelecimento,
        venda: {
            id: p.id_pedido,
            data: p.data_pedido,
            status: p.status_pedido,
            forma_pagamento: p.forma_pagamento,
            total: Number(p.valor_total),
            valor_recebido: Number(p.valor_recebido),
            troco: Number(p.valor_troco),
            consumidor_final: p.cliente_cpf === CPF_CONSUMIDOR_FINAL,
            cliente: { cpf: p.cliente_cpf, nome: p.cliente_nome },
            operador: { cpf: p.operador_cpf, nome: p.operador_nome }
        },
        itens: itens.rows.map((i) => ({
            codigo: i.codigo,
            nome: i.nome,
            unidade: String(i.unidade).trim().toUpperCase(),
            quantidade: Number(i.quantidade),
            preco_unitario: Number(i.preco_unitario),
            subtotal: Number((centavos(i.preco_unitario) * Number(i.quantidade) / 100).toFixed(2))
        }))
    };
}

// GET /caixa/vendas/:id  (reimpressão do comprovante)
exports.obterVenda = async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({ sucesso: false, mensagem: 'Venda inválida.' });
        }

        const resumo = await montarResumo((sql, p) => query(sql, p), id);
        if (!resumo) {
            return res.status(404).json({ sucesso: false, mensagem: 'Venda não encontrada.' });
        }

        // Operador só vê as próprias vendas; gerente vê todas.
        if (req.sessao.tipo_acesso !== 'GERENTE' && resumo.venda.operador.cpf !== req.sessao.cpf_pessoa) {
            return res.status(403).json({ sucesso: false, mensagem: 'Esta venda pertence a outro operador.' });
        }

        return res.json({ sucesso: true, ...resumo });
    } catch (erro) {
        console.error('Erro ao obter venda:', erro);
        return res.status(500).json({ sucesso: false, mensagem: 'Erro ao consultar a venda.' });
    }
};

/* ---------- finalização da venda ---------- */
// POST /caixa/vendas  { itens:[{codigo, quantidade}], cpf_cliente, forma_pagamento, valor_recebido, chave_venda }
exports.registrarVenda = async (req, res) => {
    const client = await pool.connect();
    let emTransacao = false;

    try {
        const operadorCpf = req.sessao.cpf_pessoa;
        const itens = validarItens(req.body.itens);

        const cpfCliente = soDigitos(req.body.cpf_cliente) || CPF_CONSUMIDOR_FINAL;
        if (!/^\d{11}$/.test(cpfCliente)) throw new ErroNegocio('CPF do cliente inválido.');

        const forma = String(req.body.forma_pagamento || '').toUpperCase();
        if (!FORMAS_PAGAMENTO.includes(forma)) throw new ErroNegocio('Selecione uma forma de pagamento válida.');

        const chave = String(req.body.chave_venda || '').trim();
        if (!/^[A-Za-z0-9-]{8,64}$/.test(chave)) throw new ErroNegocio('Identificador da venda inválido. Recarregue a página do caixa.');

        // Venda já registrada com esta chave (reenvio): devolve a mesma venda, sem duplicar.
        const existente = await client.query(
            'SELECT id_pedido FROM public.pedido WHERE chave_venda = $1 AND origem = \'CAIXA\'', [chave]
        );
        if (existente.rows.length) {
            const resumo = await montarResumo((sql, p) => client.query(sql, p), existente.rows[0].id_pedido);
            return res.json({ sucesso: true, repetida: true, ...resumo });
        }

        await client.query('BEGIN');
        emTransacao = true;

        // 1) Travar os produtos (ordem fixa evita deadlock entre caixas).
        const produtosBanco = await client.query(`
            SELECT codigo::TEXT AS codigo, nome, preco, estoque, id_unidade_medida
            FROM public.produto
            WHERE codigo = ANY($1::BIGINT[])
            ORDER BY codigo
            FOR UPDATE
        `, [itens.map((i) => i.codigo)]);

        if (produtosBanco.rows.length !== itens.length) {
            throw new ErroNegocio('Um ou mais produtos não foram encontrados.', 404);
        }
        const mapa = new Map(produtosBanco.rows.map((p) => [p.codigo, p]));

        // 2) Validar estoque e unidade (de novo, no momento da confirmação).
        for (const item of itens) {
            const p = mapa.get(item.codigo);
            const unidade = String(p.id_unidade_medida || '').trim().toUpperCase();

            if (unidade !== 'KG' && !Number.isInteger(item.quantidade)) {
                throw new ErroNegocio(`${p.nome} é vendido por unidade e não aceita quantidade decimal.`);
            }
            if (Math.round(item.quantidade * 1000) > Math.round(Number(p.estoque) * 1000)) {
                throw new ErroNegocio(`Estoque insuficiente para ${p.nome}. Disponível: ${Number(p.estoque)}.`, 409);
            }
        }

        // 3) Cliente.
        const cliente = await client.query(
            'SELECT 1 FROM public.cliente WHERE pessoa_cpf_pessoa = $1', [cpfCliente]
        );
        if (!cliente.rows.length) throw new ErroNegocio('Cliente não encontrado.', 404);

        // 4) Pedido do caixa (começa como CARRINHO, como as compras online).
        const pedido = await client.query(`
            INSERT INTO public.pedido
                (cliente_cpf, status_pedido, forma_pagamento, origem, operador_cpf, chave_venda)
            VALUES ($1, 'CARRINHO', $2, 'CAIXA', $3, $4)
            RETURNING id_pedido
        `, [cpfCliente, forma, operadorCpf, chave]);
        const idPedido = pedido.rows[0].id_pedido;

        // 5) Itens: nome e preço copiados do banco. O gatilho calcula valor_total.
        for (const item of itens) {
            const p = mapa.get(item.codigo);
            await client.query(`
                INSERT INTO public.item_pedido (pedido_id, produto_id, descricao_produto, quantidade, preco_unitario)
                VALUES ($1, $2, $3, $4, $5)
            `, [idPedido, item.codigo, p.nome, item.quantidade, p.preco]);
        }

        const totalBanco = await client.query('SELECT valor_total FROM public.pedido WHERE id_pedido = $1', [idPedido]);
        const total = centavos(totalBanco.rows[0].valor_total);
        if (total <= 0) throw new ErroNegocio('O total da venda deve ser maior que zero.');

        // 6) Pagamento (única forma). Troco só existe em dinheiro.
        let recebido = total;
        let troco = 0;
        if (forma === 'DINHEIRO') {
            const informado = centavos(req.body.valor_recebido);
            if (!Number.isFinite(informado) || informado < total) {
                throw new ErroNegocio('O valor recebido em dinheiro não cobre o total da venda.');
            }
            recebido = informado;
            troco = informado - total;
        }

        await client.query(
            'UPDATE public.pedido SET valor_recebido = $1, valor_troco = $2 WHERE id_pedido = $3',
            [(recebido / 100).toFixed(2), (troco / 100).toFixed(2), idPedido]
        );

        // 7) PAGO: o gatilho confere e baixa o estoque. FINALIZADO: venda presencial já entregue.
        await client.query(`UPDATE public.pedido SET status_pedido = 'PAGO' WHERE id_pedido = $1`, [idPedido]);
        await client.query(`UPDATE public.pedido SET status_pedido = 'FINALIZADO' WHERE id_pedido = $1`, [idPedido]);

        const resumo = await montarResumo((sql, p) => client.query(sql, p), idPedido);

        await client.query('COMMIT');
        emTransacao = false;

        return res.status(201).json({ sucesso: true, ...resumo });
    } catch (erro) {
        if (emTransacao) {
            try { await client.query('ROLLBACK'); } catch (e) { /* já encerrada */ }
        }

        if (erro instanceof ErroNegocio) {
            return res.status(erro.status).json({ sucesso: false, mensagem: erro.message });
        }

        // Estoque barrado pelo gatilho do banco (última linha de defesa).
        if (erro.code === 'P0001' && /Estoque insuficiente/i.test(erro.message)) {
            return res.status(409).json({ sucesso: false, mensagem: erro.message });
        }

        // Duas requisições com a mesma chave ao mesmo tempo: a segunda cai aqui.
        if (erro.code === '23505') {
            return res.status(409).json({ sucesso: false, mensagem: 'Esta venda já foi registrada.' });
        }

        console.error('Erro ao registrar venda no caixa:', erro);
        return res.status(500).json({ sucesso: false, mensagem: 'Não foi possível registrar a venda.' });
    } finally {
        client.release();
    }
};
