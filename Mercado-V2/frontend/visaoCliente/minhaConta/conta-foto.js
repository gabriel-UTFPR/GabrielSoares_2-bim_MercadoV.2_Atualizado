/* =====================================================
   Mercado V.2 - Foto de perfil (Meus Dados)
   Escolher, recortar (quadrado), salvar, substituir e remover.
   A foto fica em imagens_clientes/<cpf>.png no servidor, nunca no banco.
   ===================================================== */
'use strict';

(function () {
    const API = window.MERCADO_API;
    const TIPOS = ['image/jpeg', 'image/png', 'image/webp'];
    const MAX_BYTES = 5 * 1024 * 1024;
    const TAM_PREVIA = 320;   // lado do recorte na tela
    const TAM_SAIDA = 512;    // lado da imagem enviada

    const $ = (id) => document.getElementById(id);
    const el = {
        avatar: $('fotoAvatar'), escolher: $('fotoEscolher'), remover: $('fotoRemover'), arquivo: $('fotoArquivo'),
        msg: $('fotoMensagem'), dialogo: $('fotoDialogo'), canvas: $('fotoCanvas'), zoom: $('fotoZoom'),
        salvar: $('fotoSalvar'), cancelar: $('fotoCancelar'), menos: $('fotoZoomMenos'), mais: $('fotoZoomMais')
    };

    let nomeCliente = '';
    let temFoto = false;
    const corte = { img: null, base: 1, zoom: 1, ox: 0, oy: 0, arrastando: false, px: 0, py: 0 };

    function mensagem(texto, tipo) {
        el.msg.textContent = texto || '';
        el.msg.className = `foto__mensagem ${tipo || ''}`;
        el.msg.hidden = !texto;
    }

    function atualizarAvatar() {
        MercadoAvatar.preencher(el.avatar, { nome: nomeCliente, temFoto, versao: Date.now() });
        el.escolher.textContent = temFoto ? 'Substituir foto' : 'Cadastrar foto';
        el.remover.hidden = !temFoto;
        const cab = $('avatarCabecalho');
        if (cab) MercadoAvatar.preencher(cab, { nome: nomeCliente, temFoto, versao: Date.now() });
    }

    /* ---------- recorte ---------- */
    function limitar() {
        const w = corte.img.width * corte.base * corte.zoom;
        const h = corte.img.height * corte.base * corte.zoom;
        corte.ox = Math.min(0, Math.max(TAM_PREVIA - w, corte.ox));
        corte.oy = Math.min(0, Math.max(TAM_PREVIA - h, corte.oy));
    }

    function desenhar() {
        const ctx = el.canvas.getContext('2d');
        ctx.clearRect(0, 0, TAM_PREVIA, TAM_PREVIA);
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, TAM_PREVIA, TAM_PREVIA);
        const esc = corte.base * corte.zoom;
        ctx.drawImage(corte.img, corte.ox, corte.oy, corte.img.width * esc, corte.img.height * esc);
    }

    function definirZoom(novo) {
        const z = Math.min(4, Math.max(1, novo));
        // mantém o centro do recorte fixo ao aproximar/afastar
        const cx = (TAM_PREVIA / 2 - corte.ox) / (corte.base * corte.zoom);
        const cy = (TAM_PREVIA / 2 - corte.oy) / (corte.base * corte.zoom);
        corte.zoom = z;
        corte.ox = TAM_PREVIA / 2 - cx * corte.base * z;
        corte.oy = TAM_PREVIA / 2 - cy * corte.base * z;
        limitar();
        el.zoom.value = String(z);
        desenhar();
    }

    function abrirRecorte(img) {
        corte.img = img;
        corte.base = Math.max(TAM_PREVIA / img.width, TAM_PREVIA / img.height);
        corte.zoom = 1;
        corte.ox = (TAM_PREVIA - img.width * corte.base) / 2;
        corte.oy = (TAM_PREVIA - img.height * corte.base) / 2;
        el.zoom.value = '1';
        desenhar();
        if (typeof el.dialogo.showModal === 'function') el.dialogo.showModal(); else el.dialogo.setAttribute('open', '');
    }

    function fecharRecorte() {
        if (typeof el.dialogo.close === 'function') el.dialogo.close(); else el.dialogo.removeAttribute('open');
        corte.img = null;
        el.arquivo.value = '';
    }

    function validarArquivo(arq) {
        if (!TIPOS.includes(arq.type)) return 'Formato inválido. Use JPG, JPEG, PNG ou WEBP.';
        if (arq.size > MAX_BYTES) return 'A foto deve ter no máximo 5 MB.';
        if (arq.size === 0) return 'O arquivo está vazio.';
        return '';
    }

    function aoEscolherArquivo() {
        const arq = el.arquivo.files && el.arquivo.files[0];
        if (!arq) return;
        const erro = validarArquivo(arq);
        if (erro) { mensagem(erro, 'erro'); el.arquivo.value = ''; return; }
        mensagem('', '');

        const url = URL.createObjectURL(arq);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); abrirRecorte(img); };
        img.onerror = () => { URL.revokeObjectURL(url); mensagem('Não foi possível ler a imagem escolhida.', 'erro'); el.arquivo.value = ''; };
        img.src = url;
    }

    function configurarArraste() {
        const c = el.canvas;
        c.addEventListener('pointerdown', (e) => { corte.arrastando = true; corte.px = e.clientX; corte.py = e.clientY; c.setPointerCapture(e.pointerId); });
        c.addEventListener('pointermove', (e) => {
            if (!corte.arrastando) return;
            const f = TAM_PREVIA / c.getBoundingClientRect().width;
            corte.ox += (e.clientX - corte.px) * f;
            corte.oy += (e.clientY - corte.py) * f;
            corte.px = e.clientX; corte.py = e.clientY;
            limitar(); desenhar();
        });
        const soltar = () => { corte.arrastando = false; };
        c.addEventListener('pointerup', soltar);
        c.addEventListener('pointercancel', soltar);
        c.addEventListener('wheel', (e) => { e.preventDefault(); definirZoom(corte.zoom + (e.deltaY < 0 ? 0.1 : -0.1)); }, { passive: false });
        c.addEventListener('keydown', (e) => {
            const passo = 12;
            if (e.key === 'ArrowLeft') corte.ox += passo;
            else if (e.key === 'ArrowRight') corte.ox -= passo;
            else if (e.key === 'ArrowUp') corte.oy += passo;
            else if (e.key === 'ArrowDown') corte.oy -= passo;
            else if (e.key === '+' || e.key === '=') return definirZoom(corte.zoom + 0.1);
            else if (e.key === '-') return definirZoom(corte.zoom - 0.1);
            else return;
            e.preventDefault(); limitar(); desenhar();
        });
    }

    /* ---------- envio ---------- */
    async function salvarRecorte() {
        if (!corte.img) return;
        el.salvar.disabled = true;
        el.salvar.textContent = 'Salvando…';

        try {
            const saida = document.createElement('canvas');
            saida.width = saida.height = TAM_SAIDA;
            const f = TAM_SAIDA / TAM_PREVIA;
            const esc = corte.base * corte.zoom * f;
            const ctx = saida.getContext('2d');
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, TAM_SAIDA, TAM_SAIDA);
            ctx.drawImage(corte.img, corte.ox * f, corte.oy * f, corte.img.width * esc, corte.img.height * esc);

            const blob = await new Promise((ok) => saida.toBlob(ok, 'image/png'));
            if (!blob) throw new Error('Não foi possível gerar a imagem recortada.');
            if (blob.size > MAX_BYTES) throw new Error('A foto recortada ficou maior que 5 MB.');

            const form = new FormData();
            form.append('foto', blob, 'foto.png');

            const resposta = await fetch(`${API}/cliente-area/foto`, { method: 'PUT', body: form, credentials: 'include' });
            const dados = await resposta.json().catch(() => ({}));
            if (!resposta.ok || !dados.sucesso) throw new Error(dados.mensagem || 'Não foi possível salvar a foto.');

            temFoto = true;
            fecharRecorte();
            atualizarAvatar();
            mensagem('Foto de perfil salva com sucesso!', 'sucesso');
        } catch (erro) {
            mensagem(erro.message, 'erro');
            fecharRecorte();
        } finally {
            el.salvar.disabled = false;
            el.salvar.textContent = 'Salvar foto';
        }
    }

    async function removerFoto() {
        if (!window.confirm('Remover sua foto de perfil?')) return;
        el.remover.disabled = true;
        try {
            const resposta = await fetch(`${API}/cliente-area/foto`, { method: 'DELETE', credentials: 'include' });
            const dados = await resposta.json().catch(() => ({}));
            if (!resposta.ok || !dados.sucesso) throw new Error(dados.mensagem || 'Não foi possível remover a foto.');
            temFoto = false;
            atualizarAvatar();
            mensagem('Foto removida.', 'sucesso');
        } catch (erro) {
            mensagem(erro.message, 'erro');
        } finally {
            el.remover.disabled = false;
        }
    }

    async function iniciar() {
        el.escolher.addEventListener('click', () => el.arquivo.click());
        el.arquivo.addEventListener('change', aoEscolherArquivo);
        el.remover.addEventListener('click', removerFoto);
        el.cancelar.addEventListener('click', fecharRecorte);
        el.dialogo.addEventListener('cancel', () => { corte.img = null; el.arquivo.value = ''; });
        el.salvar.addEventListener('click', salvarRecorte);
        el.zoom.addEventListener('input', () => definirZoom(Number(el.zoom.value)));
        el.menos.addEventListener('click', () => definirZoom(corte.zoom - 0.2));
        el.mais.addEventListener('click', () => definirZoom(corte.zoom + 0.2));
        configurarArraste();

        try {
            const resposta = await fetch(`${API}/auth/minha-sessao`, { credentials: 'include' });
            const dados = await resposta.json();
            if (dados && dados.sessao) {
                nomeCliente = dados.sessao.nome_pessoa || '';
                temFoto = dados.sessao.tem_foto === true;
            }
        } catch (e) { /* mantém avatar com inicial */ }
        atualizarAvatar();
    }

    // O nome pode ser alterado no formulário: o avatar acompanha a primeira letra.
    window.MercadoFotoConta = { definirNome(nome) { nomeCliente = nome || nomeCliente; if (!temFoto) atualizarAvatar(); } };

    document.addEventListener('DOMContentLoaded', iniciar);
})();
