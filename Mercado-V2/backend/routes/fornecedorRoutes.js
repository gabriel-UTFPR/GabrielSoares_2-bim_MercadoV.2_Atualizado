const express = require('express');
const router = express.Router();
const { autenticarUsuario } = require('../middlewares/autenticacaoMiddleware');
const { autorizarGerente } = require('../middlewares/autorizarGerenteMiddleware');
const fornecedorController = require('../controllers/fornecedorController');

// Rotas do CRUD de Unidades de Medida
router.get('/listar', fornecedorController.listarFornecedore);
router.get('/:id', autenticarUsuario, autorizarGerente, fornecedorController.obterFornecedor);
router.post('/', autenticarUsuario, autorizarGerente, fornecedorController.criarFornecedor);
router.put('/:id', autenticarUsuario, autorizarGerente, fornecedorController.atualizarFornecedor);
router.delete('/:id', autenticarUsuario, autorizarGerente, fornecedorController.deletarFornecedor);

module.exports = router;