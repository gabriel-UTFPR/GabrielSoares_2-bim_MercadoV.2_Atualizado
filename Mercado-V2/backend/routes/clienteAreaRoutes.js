'use strict';

const express = require('express');
const multer = require('multer');
const router = express.Router();
const { autenticarUsuario } = require('../middlewares/autenticacaoMiddleware');
const controller = require('../controllers/clienteAreaController');
const fotoController = require('../controllers/fotoPerfilController');
const { TAMANHO_MAXIMO_BYTES, TIPOS_PERMITIDOS } = require('../config/imagens');

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: TAMANHO_MAXIMO_BYTES, files: 1 },
    fileFilter: (req, file, cb) => cb(null, TIPOS_PERMITIDOS.includes(file.mimetype))
});

function receberFoto(req, res, next) {
    upload.single('foto')(req, res, (erro) => {
        if (erro) {
            const grande = erro.code === 'LIMIT_FILE_SIZE';
            return res.status(400).json({ sucesso: false, mensagem: grande ? 'A foto deve ter no máximo 5 MB.' : 'Arquivo de imagem inválido.' });
        }
        next();
    });
}

router.get('/pedidos', autenticarUsuario, controller.meusPedidos);
router.get('/dados', autenticarUsuario, controller.meusDados);
router.put('/dados', autenticarUsuario, controller.atualizarMeusDados);

// Foto de perfil do próprio cliente (CPF vem da sessão)
router.get('/foto', autenticarUsuario, fotoController.obterFoto);
router.put('/foto', autenticarUsuario, receberFoto, fotoController.enviarFoto);
router.delete('/foto', autenticarUsuario, fotoController.removerFoto);

module.exports = router;
