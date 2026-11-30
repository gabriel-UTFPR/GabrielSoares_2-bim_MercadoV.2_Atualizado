'use strict';

// Converte erros comuns do PostgreSQL em respostas claras (400) em vez de "erro interno".
// Devolve true quando já respondeu.
function tratarErroBanco(erro, res) {
    const mapa = {
        '22001': 'Um dos textos informados é maior do que o permitido.',
        '22P02': 'Um dos valores informados é inválido.',
        '22003': 'Um dos números informados está fora do limite permitido.',
        '22007': 'Uma das datas informadas é inválida.',
        '23502': 'Preencha todos os campos obrigatórios.',
        '23514': 'Um dos valores informados não é permitido.'
    };

    if (erro && mapa[erro.code]) {
        res.status(400).json({ sucesso: false, mensagem: mapa[erro.code] });
        return true;
    }
    return false;
}

// Texto obrigatório com limite de tamanho. Devolve o texto limpo ou null se inválido.
function textoLimitado(valor, max) {
    const t = String(valor ?? '').trim();
    return t && t.length <= max ? t : null;
}

const soDigitos = (v) => String(v ?? '').replace(/\D/g, '');

module.exports = { tratarErroBanco, textoLimitado, soDigitos };
