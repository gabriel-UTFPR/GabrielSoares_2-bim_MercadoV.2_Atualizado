const { query } = require('../database');
const { tratarErroBanco } = require('../utils/erros');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { PASTA_PRODUTOS } = require('../config/imagens');

// Colunas devolvidas pela API de produtos.
// codigo vira número (BIGINT chega como texto do driver pg).
const COLUNAS = `
    codigo::TEXT AS codigo, nome, descricao, preco, estoque,
    id_categoria, id_fornecedor, id_unidade_medida
`;

function codigoValido(valor) {
    return /^\d{1,18}$/.test(String(valor ?? '').trim());
}

// Valida os campos do produto. Devolve { erro } ou { dados } já limpos.
function validarCamposProduto(corpo) {
    const nome = String(corpo.nome ?? '').trim();
    const descricao = corpo.descricao ? String(corpo.descricao).trim() : null;
    const preco = Number(corpo.preco);
    const estoque = corpo.estoque === undefined || corpo.estoque === '' ? 0 : Number(corpo.estoque);

    if (!nome || nome.length > 100) return { erro: 'Informe o nome do produto (até 100 caracteres).' };
    if (descricao && descricao.length > 2000) return { erro: 'A descrição pode ter no máximo 2000 caracteres.' };
    if (!corpo.id_categoria) return { erro: 'Selecione a categoria.' };
    if (!corpo.id_fornecedor) return { erro: 'Selecione o fornecedor.' };
    if (!corpo.id_unidade_medida) return { erro: 'Selecione a unidade de medida.' };
    if (!Number.isFinite(preco) || preco < 0 || preco > 99999999.99 || Math.abs(preco * 100 - Math.round(preco * 100)) > 1e-6) {
        return { erro: 'Informe um preço válido (zero ou maior, com até 2 casas decimais).' };
    }
    if (!Number.isFinite(estoque) || estoque < 0 || estoque > 9999999.999 || Math.abs(estoque * 1000 - Math.round(estoque * 1000)) > 1e-6) {
        return { erro: 'Informe um estoque válido (zero ou maior, com até 3 casas decimais).' };
    }
    if (String(corpo.id_unidade_medida).toUpperCase() !== 'KG' && !Number.isInteger(estoque)) {
        return { erro: 'Somente produtos vendidos em KG aceitam estoque decimal.' };
    }

    return { dados: { nome, descricao, preco, estoque } };
}

function tratarErroRelacionamento(error, res) {
    if (error.code === '23503') {
        if (error.constraint === 'produtos_categoria_fk') {
            return res.status(400).json({ sucesso: false, mensagem: 'A categoria informada não existe no cadastro.' });
        }
        if (error.constraint === 'produtos_fornecedor_fk') {
            return res.status(400).json({ sucesso: false, mensagem: 'O fornecedor informado não existe no cadastro.' });
        }
        if (error.constraint === 'produtos_unidade_medida_fk') {
            return res.status(400).json({ sucesso: false, mensagem: 'A unidade de medida informada não existe no cadastro.' });
        }
        return res.status(400).json({ sucesso: false, mensagem: 'Relacionamento inválido.' });
    }
    return null;
}

// Listar todos os produtos
exports.listarProdutos = async (req, res) => {
    try {
        const result = await query(`SELECT ${COLUNAS} FROM public.produto ORDER BY nome, codigo`);
        res.json({ sucesso: true, produtos: result.rows });
    } catch (error) {
        console.error('Erro ao listar produtos:', error);
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao listar produtos.' });
    }
};

// Obter produto por código
exports.obterProduto = async (req, res) => {
    try {
        const codigo = String(req.params.id || '').trim();
        if (!codigoValido(codigo)) {
            return res.status(400).json({ sucesso: false, mensagem: 'Código inválido.' });
        }

        const result = await query(`SELECT ${COLUNAS} FROM public.produto WHERE codigo = $1`, [codigo]);
        if (result.rows.length === 0) {
            return res.status(404).json({ sucesso: false, mensagem: 'Produto não encontrado.' });
        }

        res.json({ sucesso: true, produto: result.rows[0] });
    } catch (error) {
        console.error('Erro ao obter produto:', error);
        res.status(500).json({ sucesso: false, mensagem: 'Erro interno do servidor.' });
    }
};

// Criar produto
exports.criarProduto = async (req, res) => {
    try {
        const { codigo, nome, descricao, id_categoria, id_fornecedor, id_unidade_medida, estoque, preco } = req.body;

        const v = validarCamposProduto(req.body);
        if (v.erro) {
            return res.status(400).json({ sucesso: false, mensagem: v.erro });
        }
        if (!codigoValido(codigo)) {
            return res.status(400).json({ sucesso: false, mensagem: 'Informe um código numérico de até 18 dígitos.' });
        }

        const sql = `
            INSERT INTO public.produto (codigo, nome, descricao, id_categoria, id_fornecedor, id_unidade_medida, estoque, preco)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            RETURNING ${COLUNAS}
        `;

        const result = await query(sql, [
            String(codigo).trim(),
            v.dados.nome,
            v.dados.descricao,
            id_categoria,
            id_fornecedor,
            String(id_unidade_medida).trim().toUpperCase(),
            v.dados.estoque,
            v.dados.preco
        ]);

        res.status(201).json({ sucesso: true, mensagem: 'Produto inserido com sucesso!', produto: result.rows[0] });
    } catch (error) {
        console.error('Erro ao criar produto:', error);
        if (tratarErroBanco(error, res)) return;
        if (error.code === '23505') {
            return res.status(409).json({ sucesso: false, mensagem: 'Já existe um produto com esse código.' });
        }
        if (tratarErroRelacionamento(error, res)) return;
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao inserir produto no banco de dados.' });
    }
};

// Atualizar produto
exports.atualizarProduto = async (req, res) => {
    try {
        const codigo = String(req.params.id || '').trim();
        if (!codigoValido(codigo)) {
            return res.status(400).json({ sucesso: false, mensagem: 'Código inválido.' });
        }

        const { nome, descricao, id_categoria, id_fornecedor, id_unidade_medida, preco } = req.body;

        const v = validarCamposProduto({ ...req.body, estoque: 0 });
        if (v.erro) {
            return res.status(400).json({ sucesso: false, mensagem: v.erro });
        }

        // O estoque não é sobrescrito na edição normal. A reposição possui rota própria
        // e soma a quantidade de forma atômica para não perder entradas simultâneas.
        const sql = `
            UPDATE public.produto
            SET nome = $1,
                descricao = $2,
                id_categoria = $3,
                id_fornecedor = $4,
                id_unidade_medida = $5,
                preco = $6
            WHERE codigo = $7
            RETURNING ${COLUNAS}
        `;

        const result = await query(sql, [
            v.dados.nome,
            v.dados.descricao,
            id_categoria,
            id_fornecedor,
            String(id_unidade_medida).trim().toUpperCase(),
            v.dados.preco,
            codigo
        ]);

        if (result.rows.length === 0) {
            return res.status(404).json({ sucesso: false, mensagem: 'Produto não encontrado.' });
        }

        res.json({ sucesso: true, mensagem: 'Produto alterado com sucesso!', produto: result.rows[0] });
    } catch (error) {
        console.error('Erro ao atualizar produto:', error);
        if (tratarErroBanco(error, res)) return;
        if (tratarErroRelacionamento(error, res)) return;
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao atualizar produto.' });
    }
};

// Repor estoque sem substituir a quantidade que já existe.
exports.reporEstoque = async (req, res) => {
    try {
        const codigo = String(req.params.id || '').trim();
        const quantidade = Number(req.body.quantidade);

        if (!codigoValido(codigo)) {
            return res.status(400).json({ sucesso: false, mensagem: 'Código de produto inválido.' });
        }

        if (!Number.isFinite(quantidade) || quantidade <= 0 || quantidade > 9999999.999 || Math.abs(quantidade * 1000 - Math.round(quantidade * 1000)) > 1e-6) {
            return res.status(400).json({ sucesso: false, mensagem: 'Informe uma quantidade positiva com até três casas decimais.' });
        }

        const atual = await query(
            'SELECT id_unidade_medida FROM public.produto WHERE codigo = $1',
            [codigo]
        );

        if (atual.rows.length === 0) {
            return res.status(404).json({ sucesso: false, mensagem: 'Produto não encontrado.' });
        }

        if (atual.rows[0].id_unidade_medida !== 'KG' && !Number.isInteger(quantidade)) {
            return res.status(400).json({
                sucesso: false,
                mensagem: 'Somente produtos vendidos em KG permitem reposição com quantidade decimal.'
            });
        }

        const resultado = await query(`
            UPDATE public.produto
            SET estoque = estoque + $1::NUMERIC
            WHERE codigo = $2
            RETURNING ${COLUNAS}
        `, [quantidade, codigo]);

        if (resultado.rows.length === 0) {
            return res.status(404).json({ sucesso: false, mensagem: 'Produto não encontrado.' });
        }

        return res.json({
            sucesso: true,
            mensagem: `Estoque reposto. Nova quantidade: ${resultado.rows[0].estoque}.`,
            produto: resultado.rows[0]
        });
    } catch (error) {
        console.error('Erro ao repor estoque:', error);

        if (error.code === '22003') {
            return res.status(400).json({ sucesso: false, mensagem: 'A quantidade ultrapassa o limite de estoque permitido.' });
        }

        return res.status(500).json({ sucesso: false, mensagem: 'Erro interno ao repor o estoque.' });
    }
};

// Upload e salvamento de imagem com Sharp (imagens_produtos/<codigo>.png)
exports.uploadImagem = async (req, res) => {
    try {
        const codigo = String(req.params.id || '').trim();
        if (!codigoValido(codigo)) {
            return res.status(400).json({ sucesso: false, mensagem: 'Código inválido.' });
        }
        if (!req.file) {
            return res.status(400).json({ sucesso: false, mensagem: 'Nenhum arquivo enviado.' });
        }

        const existe = await query('SELECT 1 FROM public.produto WHERE codigo = $1', [codigo]);
        if (existe.rows.length === 0) {
            return res.status(404).json({ sucesso: false, mensagem: 'Produto não encontrado.' });
        }

        fs.mkdirSync(PASTA_PRODUTOS, { recursive: true });
        const caminhoDestino = path.join(PASTA_PRODUTOS, `${codigo}.png`);

        // Processa e converte para PNG no tamanho ideal
        await sharp(req.file.buffer)
            .resize(300, 300, { fit: 'cover' })
            .toFormat('png')
            .toFile(caminhoDestino);

        res.json({ sucesso: true, mensagem: 'Imagem salva com sucesso!' });
    } catch (error) {
        console.error('Erro ao salvar imagem:', error);
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao processar imagem.' });
    }
};

// Deletar produto
exports.deletarProduto = async (req, res) => {
    try {
        const codigo = String(req.params.id || '').trim();
        if (!codigoValido(codigo)) {
            return res.status(400).json({ sucesso: false, mensagem: 'Código inválido.' });
        }

        const removido = await query('DELETE FROM public.produto WHERE codigo = $1', [codigo]);
        if (removido.rowCount === 0) {
            return res.status(404).json({ sucesso: false, mensagem: 'Produto não encontrado.' });
        }

        const imgPath = path.join(PASTA_PRODUTOS, `${codigo}.png`);
        if (fs.existsSync(imgPath)) {
            fs.unlinkSync(imgPath);
        }

        res.json({ sucesso: true, mensagem: 'Produto excluído com sucesso!' });
    } catch (error) {
        console.error('Erro ao deletar produto:', error);
        if (tratarErroBanco(error, res)) return;
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao excluir produto.' });
    }
};
