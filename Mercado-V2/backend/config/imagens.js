'use strict';

const path = require('path');

// Pastas de imagens (fora do banco de dados).
// Produtos: <codigo>.png        Clientes: <cpf somente numeros>.png
const RAIZ = path.join(__dirname, '../..');

module.exports = {
    PASTA_PRODUTOS: path.join(RAIZ, 'imagens_produtos'),
    PASTA_CLIENTES: path.join(RAIZ, 'imagens_clientes'),
    TAMANHO_MAXIMO_BYTES: 5 * 1024 * 1024,
    TIPOS_PERMITIDOS: ['image/jpeg', 'image/png', 'image/webp']
};
