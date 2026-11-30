const express = require('express');
const router = express.Router();
const { autenticarUsuario } = require('../middlewares/autenticacaoMiddleware');
const { autorizarGerente } = require('../middlewares/autorizarGerenteMiddleware');
const clienteController = require('./../controllers/clienteController');

// CRUD de Clientes

router.get('/abrirCrudCliente', autenticarUsuario, autorizarGerente, clienteController.abrirCrudCliente);
router.get('/', autenticarUsuario, autorizarGerente, clienteController.listarClientes);
router.post('/', autenticarUsuario, autorizarGerente, clienteController.criarCliente);
router.get('/:id', autenticarUsuario, autorizarGerente, clienteController.obterCliente);
router.put('/:id', autenticarUsuario, autorizarGerente, clienteController.atualizarCliente);
router.delete('/:id', autenticarUsuario, autorizarGerente, clienteController.deletarCliente);

module.exports = router;
