const express = require('express');
const router = express.Router();
const { autenticarUsuario } = require('../middlewares/autenticacaoMiddleware');
const { autorizarGerente } = require('../middlewares/autorizarGerenteMiddleware');
const cargoController = require('../controllers/cargoController');

// Rotas do CRUD de Unidades de Medida
router.get('/listar', autenticarUsuario, autorizarGerente, cargoController.listarCargos);
router.get('/:id', autenticarUsuario, autorizarGerente, cargoController.obterCargo);
router.post('/', autenticarUsuario, autorizarGerente, cargoController.criarCargo);
router.put('/:id', autenticarUsuario, autorizarGerente, cargoController.atualizarCargo);
router.delete('/:id', autenticarUsuario, autorizarGerente, cargoController.deletarCargo);

module.exports = router;