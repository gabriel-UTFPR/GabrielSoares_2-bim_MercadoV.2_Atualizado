const express = require('express');
const multer = require('multer');
const router = express.Router();
const { autenticarUsuario } = require('../middlewares/autenticacaoMiddleware');
const { autorizarGerente } = require('../middlewares/autorizarGerenteMiddleware');
const produtoController = require('../controllers/produtoController');

// Configura o Multer para armazenar em memória temporária para o Sharp processar
const { TAMANHO_MAXIMO_BYTES, TIPOS_PERMITIDOS } = require('../config/imagens');
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: TAMANHO_MAXIMO_BYTES, files: 1 },
    fileFilter: (req, file, cb) => cb(null, TIPOS_PERMITIDOS.includes(file.mimetype))
});

// Converte erros do multer (arquivo grande demais) em resposta JSON.
function receberImagem(req, res, next) {
    upload.single('imagem')(req, res, (erro) => {
        if (erro) {
            const grande = erro.code === 'LIMIT_FILE_SIZE';
            return res.status(400).json({ sucesso: false, mensagem: grande ? 'A imagem deve ter no máximo 5 MB.' : 'Arquivo de imagem inválido.' });
        }
        next();
    });
}

// Rotas do CRUD de Produtos
router.get('/listar', produtoController.listarProdutos);
router.get('/:id', produtoController.obterProduto);
router.post('/', autenticarUsuario, autorizarGerente, produtoController.criarProduto);
router.put('/:id', autenticarUsuario, autorizarGerente, produtoController.atualizarProduto);
router.post('/:id/repor-estoque', autenticarUsuario, autorizarGerente, produtoController.reporEstoque);
router.delete('/:id', autenticarUsuario, autorizarGerente, produtoController.deletarProduto);

// Rota para upload da imagem
router.post('/upload/:id', autenticarUsuario, autorizarGerente, receberImagem, produtoController.uploadImagem);

module.exports = router;