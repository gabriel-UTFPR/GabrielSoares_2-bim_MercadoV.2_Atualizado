/* =====================================================
   Mercado V.2 - Avatar do cliente
   Mostra a foto de perfil (GET /cliente-area/foto) ou, se não houver,
   um círculo com a primeira letra do primeiro nome.
   MercadoAvatar.preencher(elemento, { nome, temFoto, versao })
   ===================================================== */
(function () {
    'use strict';

    function inicial(nome) {
        const primeiro = String(nome || '').trim().split(/\s+/)[0] || '';
        return primeiro ? primeiro.charAt(0).toUpperCase() : '?';
    }

    function preencher(elemento, opcoes) {
        if (!elemento) return;
        const { nome, temFoto, versao } = opcoes || {};
        elemento.classList.add('avatar');
        elemento.replaceChildren();
        elemento.removeAttribute('title');

        if (temFoto) {
            const img = document.createElement('img');
            img.alt = '';
            img.src = `${window.MERCADO_API}/cliente-area/foto?v=${encodeURIComponent(versao || Date.now())}`;
            img.addEventListener('error', () => { elemento.replaceChildren(document.createTextNode(inicial(nome))); }, { once: true });
            elemento.appendChild(img);
        } else {
            elemento.textContent = inicial(nome);
        }
        elemento.setAttribute('aria-hidden', 'true');
    }

    // Busca a sessão e preenche o avatar do cabeçalho (somente cliente).
    async function carregarCabecalho(elemento, elementoNome) {
        try {
            const resposta = await fetch(`${window.MERCADO_API}/auth/minha-sessao`, { credentials: 'include' });
            const dados = await resposta.json();
            const s = dados && dados.sessao;
            if (!s || s.tipo_acesso !== 'CLIENTE') return null;
            preencher(elemento, { nome: s.nome_pessoa, temFoto: s.tem_foto === true });
            if (elementoNome) elementoNome.textContent = String(s.nome_pessoa || '').split(' ')[0];
            return s;
        } catch (e) {
            return null;
        }
    }

    window.MercadoAvatar = { preencher, inicial, carregarCabecalho };
})();
