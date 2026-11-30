const express = require('express');
const router = express.Router();
const { autenticarUsuario } = require('../middlewares/autenticacaoMiddleware');
const { autorizarGerente } = require('../middlewares/autorizarGerenteMiddleware');
const categoriaController = require('../controllers/categoriaController');

// Rotas do CRUD de Unidades de Medida
router.get('/listar', categoriaController.listarCategorias);
router.get('/:id', autenticarUsuario, autorizarGerente, categoriaController.obterCategoria);
router.post('/', autenticarUsuario, autorizarGerente, categoriaController.criarCategoria);
router.put('/:id', autenticarUsuario, autorizarGerente, categoriaController.atualizarCategoria);
router.delete('/:id', autenticarUsuario, autorizarGerente, categoriaController.deletarCategoria);

module.exports = router;