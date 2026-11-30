const express = require('express');
const router = express.Router();
const { autenticarUsuario } = require('../middlewares/autenticacaoMiddleware');
const { autorizarGerente } = require('../middlewares/autorizarGerenteMiddleware');
const unidadeMedidaController = require('../controllers/unidadeMedidaController');

// Rotas do CRUD de Unidades de Medida
router.get('/listar', unidadeMedidaController.listarUnidadesMedida);
router.get('/:id', autenticarUsuario, autorizarGerente, unidadeMedidaController.obterUnidadeMedida);
router.post('/', autenticarUsuario, autorizarGerente, unidadeMedidaController.criarUnidadeMedida);
router.put('/:id', autenticarUsuario, autorizarGerente, unidadeMedidaController.atualizarUnidadeMedida);
router.delete('/:id', autenticarUsuario, autorizarGerente, unidadeMedidaController.deletarUnidadeMedida);

module.exports = router;