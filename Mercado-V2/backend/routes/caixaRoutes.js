'use strict';

const express = require('express');
const router = express.Router();
const { autenticarUsuario } = require('../middlewares/autenticacaoMiddleware');
const { autorizarCaixa } = require('../middlewares/autorizarCaixaMiddleware');
const caixaController = require('../controllers/caixaController');

// Todas as rotas do caixa exigem login de operador de caixa ou gerente.
router.use(autenticarUsuario, autorizarCaixa);

router.get('/produtos', caixaController.buscarProdutos);
router.get('/produtos/:codigo', caixaController.obterProduto);
router.get('/clientes/:cpf', caixaController.obterCliente);
router.post('/vendas', caixaController.registrarVenda);
router.get('/vendas/:id', caixaController.obterVenda);

module.exports = router;
