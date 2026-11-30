'use strict';

// Dados impressos no comprovante do caixa. Podem ser definidos no .env.
module.exports = {
    nome: process.env.ESTABELECIMENTO_NOME || 'Mercado V.2',
    cnpj: process.env.ESTABELECIMENTO_CNPJ || '',
    endereco: process.env.ESTABELECIMENTO_ENDERECO || ''
};
