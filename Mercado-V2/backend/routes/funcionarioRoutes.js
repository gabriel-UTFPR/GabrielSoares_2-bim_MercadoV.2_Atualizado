const express = require('express');
const router = express.Router();
const { autenticarUsuario } = require('../middlewares/autenticacaoMiddleware');
const { autorizarGerente } = require('../middlewares/autorizarGerenteMiddleware');
const funcionarioController = require('./../controllers/funcionarioController');

// CRUD de Funcionarios

router.get('/abrirCrudFuncionario', autenticarUsuario, autorizarGerente, funcionarioController.abrirCrudFuncionario);
router.get('/', autenticarUsuario, autorizarGerente, funcionarioController.listarFuncionarios);
router.post('/', autenticarUsuario, autorizarGerente, funcionarioController.criarFuncionario);
router.get('/:id', autenticarUsuario, autorizarGerente, funcionarioController.obterFuncionario);
router.put('/:id', autenticarUsuario, autorizarGerente, funcionarioController.atualizarFuncionario);
router.delete('/:id', autenticarUsuario, autorizarGerente, funcionarioController.deletarFuncionario);

module.exports = router;
