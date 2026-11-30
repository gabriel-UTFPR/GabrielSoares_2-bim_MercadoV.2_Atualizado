'use strict';

const fs = require('fs');
const sharp = require('sharp');
const { PASTA_CLIENTES } = require('../config/imagens');
const { caminhoFoto, removerFotoCliente } = require('../services/fotoPerfilService');

const FORMATOS_ACEITOS = new Set(['jpeg', 'png', 'webp']);

// Somente o próprio cliente (CPF da sessão) mexe na própria foto.
function cpfDaSessao(req, res) {
    const sessao = req.sessao || {};
    if (sessao.tipo_acesso !== 'CLIENTE' || !caminhoFoto(sessao.cpf_pessoa)) {
        res.status(403).json({ sucesso: false, mensagem: 'A foto de perfil está disponível somente para clientes.' });
        return null;
    }
    return sessao.cpf_pessoa;
}

// Leitura liberada para qualquer sessão (cliente, caixa ou gerente), sempre do próprio CPF da sessão.
exports.obterFoto = (req, res) => {
    const caminho = caminhoFoto((req.sessao || {}).cpf_pessoa);
    if (!caminho) {
        return res.status(404).json({ sucesso: false, mensagem: 'Sem foto de perfil.' });
    }
    if (!fs.existsSync(caminho)) {
        return res.status(404).json({ sucesso: false, mensagem: 'Sem foto de perfil.' });
    }

    res.set('Cache-Control', 'private, no-cache');
    res.type('png');
    return res.sendFile(caminho);
};

exports.enviarFoto = async (req, res) => {
    const cpf = cpfDaSessao(req, res);
    if (!cpf) return;

    if (!req.file) {
        return res.status(400).json({ sucesso: false, mensagem: 'Envie uma imagem JPG, JPEG, PNG ou WEBP de até 5 MB.' });
    }

    try {
        // Confere o conteúdo real do arquivo (não apenas o tipo informado pelo navegador).
        const meta = await sharp(req.file.buffer).metadata();
        if (!FORMATOS_ACEITOS.has(meta.format)) {
            return res.status(400).json({ sucesso: false, mensagem: 'Formato de imagem inválido. Use JPG, JPEG, PNG ou WEBP.' });
        }

        fs.mkdirSync(PASTA_CLIENTES, { recursive: true });
        const destino = caminhoFoto(cpf);
        const temporario = `${destino}.tmp`;

        // Grava em arquivo temporário e troca: nunca fica foto antiga nem arquivo pela metade.
        await sharp(req.file.buffer)
            .rotate()
            .resize(512, 512, { fit: 'cover' })
            .toFormat('png')
            .toFile(temporario);
        fs.renameSync(temporario, destino);

        return res.json({ sucesso: true, mensagem: 'Foto de perfil salva com sucesso!' });
    } catch (erro) {
        console.error('Erro ao salvar foto de perfil:', erro);
        return res.status(400).json({ sucesso: false, mensagem: 'Não foi possível processar a imagem enviada.' });
    }
};

exports.removerFoto = (req, res) => {
    const cpf = cpfDaSessao(req, res);
    if (!cpf) return;

    try {
        removerFotoCliente(cpf);
        return res.json({ sucesso: true, mensagem: 'Foto de perfil removida.' });
    } catch (erro) {
        console.error('Erro ao remover foto de perfil:', erro);
        return res.status(500).json({ sucesso: false, mensagem: 'Não foi possível remover a foto.' });
    }
};
