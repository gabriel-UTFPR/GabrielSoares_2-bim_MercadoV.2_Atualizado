/* =====================================================
   Mercado V.2 - Tema claro/escuro (carregar no <head>, sem defer)
   1ª visita: segue o tema do dispositivo.
   Escolha manual: salva em localStorage e prevalece sobre o dispositivo.
   ===================================================== */
(function () {
    'use strict';

    const CHAVE = 'mercadoV2_tema';
    const raiz = document.documentElement;
    const consulta = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

    function lerPreferencia() {
        try {
            const v = localStorage.getItem(CHAVE);
            return v === 'dark' || v === 'light' ? v : null;
        } catch (e) { return null; }
    }

    function temaEfetivo() {
        return lerPreferencia() || (consulta && consulta.matches ? 'dark' : 'light');
    }

    function aplicar() {
        const tema = temaEfetivo();
        raiz.setAttribute('data-tema', tema);
        raiz.style.colorScheme = tema;
        atualizarBotoes(tema);
    }

    function atualizarBotoes(tema) {
        document.querySelectorAll('[data-alternar-tema]').forEach((b) => {
            const escuro = tema === 'dark';
            b.setAttribute('aria-pressed', String(escuro));
            b.setAttribute('aria-label', escuro ? 'Ativar tema claro' : 'Ativar tema escuro');
            b.title = escuro ? 'Tema claro' : 'Tema escuro';
            const icone = b.querySelector('.tema-icone');
            if (icone) icone.textContent = escuro ? '☀️' : '🌙';
        });
    }

    function alternar() {
        const novo = temaEfetivo() === 'dark' ? 'light' : 'dark';
        try { localStorage.setItem(CHAVE, novo); } catch (e) { /* sem armazenamento */ }
        aplicar();
    }

    // Segue o dispositivo enquanto não houver escolha manual.
    if (consulta) {
        const aoMudar = () => { if (!lerPreferencia()) aplicar(); };
        if (consulta.addEventListener) consulta.addEventListener('change', aoMudar);
        else if (consulta.addListener) consulta.addListener(aoMudar);
    }

    // Sincroniza abas abertas.
    window.addEventListener('storage', (e) => { if (e.key === CHAVE) aplicar(); });

    aplicar();

    function criarBotaoFlutuante() {
        if (document.querySelector('[data-alternar-tema]') || document.body.hasAttribute('data-sem-botao-tema')) {
            atualizarBotoes(temaEfetivo());
            return;
        }
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tema-botao tema-botao--flutuante';
        b.setAttribute('data-alternar-tema', '');
        b.innerHTML = '<span class="tema-icone" aria-hidden="true"></span>';
        document.body.appendChild(b);
        atualizarBotoes(temaEfetivo());
    }

    document.addEventListener('click', (e) => {
        if (e.target.closest && e.target.closest('[data-alternar-tema]')) alternar();
    });

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', criarBotaoFlutuante);
    else criarBotaoFlutuante();

    window.MercadoTema = { alternar, aplicar, atual: temaEfetivo };
})();
