const { query } = require('../database');

// Acesso ao caixa físico: gerente ou operador de caixa (sessão FUNCIONARIO).
// O cargo é conferido no banco a cada requisição.
async function autorizarCaixa(req, res, next) {
    try {
        const tipo = req.sessao && req.sessao.tipo_acesso;

        if (tipo !== 'FUNCIONARIO' && tipo !== 'GERENTE') {
            return res.status(403).json({ sucesso: false, mensagem: 'Acesso permitido somente para operadores de caixa e gerentes.' });
        }

        const r = await query(`
            SELECT 1
            FROM public.funcionario f
            JOIN public.cargo c ON c.id_cargo = f.cargo_id_cargo
            WHERE f.pessoa_cpf_pessoa = $1
              AND lower(trim(c.nome_cargo)) IN ('operador de caixa', 'gerente')
        `, [req.sessao.cpf_pessoa]);

        if (!r.rows.length) {
            return res.status(403).json({ sucesso: false, mensagem: 'Seu cargo não permite operar o caixa.' });
        }

        next();
    } catch (erro) {
        console.error('Erro ao autorizar caixa:', erro);
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao verificar permissão.' });
    }
}

module.exports = { autorizarCaixa };
