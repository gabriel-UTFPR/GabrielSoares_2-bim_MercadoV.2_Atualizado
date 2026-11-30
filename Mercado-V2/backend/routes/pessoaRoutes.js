const express = require('express');
const router = express.Router();
const { autenticarUsuario } = require('../middlewares/autenticacaoMiddleware');
const { autorizarGerente } = require('../middlewares/autorizarGerenteMiddleware');
const pessoaController = require('../controllers/pessoaController');

// CRUD de Pessoas

router.get('/abrirCrudPessoa', autenticarUsuario, autorizarGerente, pessoaController.abrirCrudPessoa);
router.get('/', autenticarUsuario, autorizarGerente, pessoaController.listarPessoas);
router.post('/', autenticarUsuario, autorizarGerente, pessoaController.criarPessoa);
router.get('/:id', autenticarUsuario, autorizarGerente, pessoaController.obterPessoa);
router.put('/:id', autenticarUsuario, autorizarGerente, pessoaController.atualizarPessoa);
router.delete('/:id', autenticarUsuario, autorizarGerente, pessoaController.deletarPessoa);

module.exports = router;
