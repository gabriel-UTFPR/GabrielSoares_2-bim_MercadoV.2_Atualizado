'use strict';

const fs = require('fs');
const path = require('path');
const { PASTA_CLIENTES } = require('../config/imagens');

// A foto de cada cliente fica em imagens_clientes/<cpf>.png (nunca no banco).
// O CPF sempre vem da sessão e é revalidado aqui: nada vindo do navegador
// entra no nome do arquivo.
function caminhoFoto(cpf) {
    const limpo = String(cpf || '');
    if (!/^\d{11}$/.test(limpo)) return null;
    return path.join(PASTA_CLIENTES, `${limpo}.png`);
}

function temFotoCliente(cpf) {
    const caminho = caminhoFoto(cpf);
    return Boolean(caminho && fs.existsSync(caminho));
}

function removerFotoCliente(cpf) {
    const caminho = caminhoFoto(cpf);
    if (caminho && fs.existsSync(caminho)) {
        fs.unlinkSync(caminho);
        return true;
    }
    return false;
}

module.exports = { caminhoFoto, temFotoCliente, removerFotoCliente };
