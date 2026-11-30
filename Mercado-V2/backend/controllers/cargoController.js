const { query } = require('../database');
const { tratarErroBanco, textoLimitado, soDigitos } = require('../utils/erros');

const CARGOS_DO_SISTEMA = ['gerente', 'operador de caixa'];
const normalizar = (n) => String(n || '').trim().toLowerCase();

// Listar todas as unidades de medida
exports.listarCargos = async (req, res) => {
    try {
        const result = await query('SELECT * FROM public.cargo ORDER BY id_cargo');
        res.json({ sucesso: true, cargos: result.rows });
    } catch (error) {
        console.error('Erro ao listar cargos:', error);
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao listar cargos.' });
    }
};

// Obter cargo por ID
exports.obterCargo = async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        if (isNaN(id)) {
            return res.status(400).json({ sucesso: false, mensagem: 'ID inválido.' });
        }

        const result = await query('SELECT * FROM public.cargo WHERE id_cargo = $1', [id]);
        if (result.rows.length === 0) {
            return res.status(404).json({ sucesso: false, mensagem: 'Cargo não encontrado.' });
        }

        res.json({ sucesso: true, cargo: result.rows[0] });
    } catch (error) {
        console.error('Erro ao obter cargo:', error);
        res.status(500).json({ sucesso: false, mensagem: 'Erro interno do servidor.' });
    }
};

// Criar cargo
exports.criarCargo = async (req, res) => {
    try {
        const { id_cargo, nome_cargo } = req.body;
        const id = parseInt(id_cargo); 

        if (!id ||isNaN(id)) {
            return res.status(400).json({ sucesso: false, mensagem: 'ID deve ser um número.' });
        }

        const nome = textoLimitado(nome_cargo, 50);
        if (!nome) {
            return res.status(400).json({ sucesso: false, mensagem: 'Informe o nome do cargo (até 50 caracteres).' });
        }

        const sql = `
            INSERT INTO public.cargo (id_cargo, nome_cargo)
            VALUES ($1, $2)
            RETURNING *
        `;

        const result = await query(sql, [id, nome]);
        res.status(201).json({ sucesso: true, mensagem: 'Cargo inserido com sucesso!', cargo: result.rows[0] });
    } catch (error) {
        console.error('Erro ao criar cargo:', error);
        if (tratarErroBanco(error, res)) return;
        if (error.code === '23505') {
            return res.status(400).json({ sucesso: false, mensagem: 'Este id já está cadastrado.' });
        }
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao inserir cargo no banco de dados.' });
    }
};

// Atualizar cargo
exports.atualizarCargo = async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        const { nome_cargo } = req.body;

        if (!id ||isNaN(id)) {
            return res.status(400).json({ sucesso: false, mensagem: 'ID deve ser um número.' });
        }

        const nome = textoLimitado(nome_cargo, 50);
        if (!nome) {
            return res.status(400).json({ sucesso: false, mensagem: 'Informe o nome do cargo (até 50 caracteres).' });
        }

        // Os acessos de gerente e de caixa dependem destes nomes: não podem ser renomeados.
        const atual = await query('SELECT nome_cargo FROM public.cargo WHERE id_cargo = $1', [id]);
        if (atual.rows.length && CARGOS_DO_SISTEMA.includes(normalizar(atual.rows[0].nome_cargo)) &&
            normalizar(atual.rows[0].nome_cargo) !== normalizar(nome)) {
            return res.status(400).json({ sucesso: false, mensagem: `O cargo "${atual.rows[0].nome_cargo}" é usado pelo controle de acesso e não pode ser renomeado.` });
        }

        const sql = `
            UPDATE public.cargo 
            SET nome_cargo = $1 
            WHERE id_cargo = $2
            RETURNING *
        `;

        const result = await query(sql, [nome, id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ sucesso: false, mensagem: 'cargo não encontrado.' });
        }

        res.json({ sucesso: true, mensagem: 'cargo alterado com sucesso!', cargo: result.rows[0] });
    } catch (error) {
        console.error('Erro ao atualizar cargo:', error);
        if (tratarErroBanco(error, res)) return;
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao atualizar cargo.' });
    }
};

// Deletar cargo
exports.deletarCargo = async (req, res) => {
    try {
        const id = parseInt(req.params.id);

        if (!id ||isNaN(id)) {
            return res.status(400).json({ sucesso: false, mensagem: 'ID deve ser um número.' });
        }

        const atual = await query('SELECT nome_cargo FROM public.cargo WHERE id_cargo = $1', [id]);
        if (!atual.rows.length) {
            return res.status(404).json({ sucesso: false, mensagem: 'Cargo não encontrado.' });
        }
        if (CARGOS_DO_SISTEMA.includes(normalizar(atual.rows[0].nome_cargo))) {
            return res.status(400).json({ sucesso: false, mensagem: `O cargo "${atual.rows[0].nome_cargo}" é usado pelo controle de acesso e não pode ser excluído.` });
        }

        await query('DELETE FROM public.cargo WHERE id_cargo = $1', [id]);

        res.json({ sucesso: true, mensagem: 'cargo excluído com sucesso!' });
    } catch (error) {
        console.error('Erro ao deletar cargo:', error);
        if (tratarErroBanco(error, res)) return;
        if (error.code === '23503') {
            return res.status(400).json({ sucesso: false, mensagem: 'Não é possível excluir: existem funcionários associados a este cargo.' });
        }
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao excluir cargo.' });
    }
};