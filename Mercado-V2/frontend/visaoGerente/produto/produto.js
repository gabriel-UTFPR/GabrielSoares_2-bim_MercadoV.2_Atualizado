const URL_API = window.MERCADO_API;
const SILHUETA_URL = `${URL_API}/imagens_produtos/silhueta.jpg`;

let oQueEstaFazendo = '';
let produto = null;
bloquearAtributos(true);

async function inicializar() {
    carregarImagem(null);
    await carregarCategoria();
    await carregarFornecedor();
    await carregarUnidadesMedida();
    await listar();
}

// Monta as opções com DOM (sem innerHTML) para nomes cadastrados não virarem HTML.
function preencherSelect(select, textoPadrao, itens, valor, texto) {
    select.replaceChildren(new Option(textoPadrao, ''));
    itens.forEach((item) => select.append(new Option(texto(item), valor(item))));
}

async function carregarLista(idSelect, rota, chaveLista, textoPadrao, valor, texto, textoErro) {
    const select = document.getElementById(idSelect);
    try {
        const resposta = await fetch(`${URL_API}${rota}`);
        const data = await resposta.json();
        if (!data.sucesso) throw new Error(data.mensagem || 'Falha ao carregar.');
        preencherSelect(select, textoPadrao, data[chaveLista], valor, texto);
    } catch (erro) {
        preencherSelect(select, textoErro, [], () => '', () => '');
    }
}

async function carregarCategoria() {
    await carregarLista('selectId_categoria', '/categoria/listar', 'categorias', '-- Selecione uma categoria --',
        (c) => c.id_categoria, (c) => `${c.id_categoria} - ${c.nome_categoria}`, 'Erro ao carregar categorias');
}

async function carregarUnidadesMedida() {
    await carregarLista('selectId_unidade_medida', '/unidade_medida/listar', 'unidades', '-- Selecione uma Unidade --',
        (u) => u.id_unidade_medida, (u) => `${u.id_unidade_medida} - ${u.nome_unidade_medida}`, 'Erro ao carregar unidades');
}

async function carregarFornecedor() {
    await carregarLista('selectId_Fornecedor', '/fornecedor/listar', 'fornecedores', '-- Selecione um fornecedor --',
        (f) => f.id_fornecedor, (f) => `${f.id_fornecedor} - ${f.nome_fornecedor}`, 'Erro ao carregar fornecedores');
}

function carregarImagem(id) {
    const img = document.getElementById('imgProduto');
    // Se a própria silhueta falhar, evita laço infinito de erro.
    img.onerror = () => { img.onerror = null; img.src = SILHUETA_URL; };
    if (!id) {
        img.src = SILHUETA_URL;
        return;
    }
    img.src = `${URL_API}/imagens_produtos/${encodeURIComponent(id)}.png?t=${new Date().getTime()}`;
}

function acionarUpload() {
    if (oQueEstaFazendo !== 'inserindo' && oQueEstaFazendo !== 'alterando') {
        mostrarAviso("Clique em Inserir ou Alterar primeiro para poder escolher uma imagem.");
        return;
    }
    document.getElementById('inputImagem').click();
}

function previewImagem() {
    const inputFiles = document.getElementById('inputImagem').files;
    if (inputFiles.length > 0) {
        const arq = inputFiles[0];
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(arq.type)) {
            document.getElementById('inputImagem').value = '';
            mostrarAviso("Formato inválido. Use JPG, JPEG, PNG ou WEBP.");
            return;
        }
        if (arq.size > 5 * 1024 * 1024) {
            document.getElementById('inputImagem').value = '';
            mostrarAviso("A imagem deve ter no máximo 5 MB.");
            return;
        }
        const url = URL.createObjectURL(inputFiles[0]);
        document.getElementById('imgProduto').src = url;
        mostrarAviso("Imagem escolhida! Clique em Salvar para concluir.");
    }
}

async function uploadImagemParaServidor(id) {
    const inputFiles = document.getElementById('inputImagem').files;
    if (inputFiles.length === 0) return '';

    const formData = new FormData();
    formData.append('imagem', inputFiles[0]);

    try {
        const resposta = await fetch(`${URL_API}/produto/upload/${id}`, {
            method: 'POST',
            body: formData
        });
        if (!resposta.ok) {
            const dados = await resposta.json().catch(() => ({}));
            return dados.mensagem || "Não foi possível salvar a imagem.";
        }
        return '';
    } catch (erro) {
        console.error("Erro ao enviar imagem:", erro);
        return "Não foi possível enviar a imagem.";
    }
}

async function procurePorChavePrimaria(chave) {
    try {
        const resposta = await fetch(`${URL_API}/produto/${chave}`);
        const data = await resposta.json();
        return data.sucesso ? data.produto : null;
    } catch (erro) {
        return null;
    }
}

async function procure() {
    const id_produto = document.getElementById("inputId_produto").value.trim();
    if (!/^\d{1,18}$/.test(id_produto)) {
        mostrarAviso("O código precisa ser numérico (até 18 dígitos)");
        return;
    }

    produto = await procurePorChavePrimaria(id_produto);
    oQueEstaFazendo = '';
    
    if (produto) {
        mostrarDadosProduto(produto);
        carregarImagem(id_produto);
        document.getElementById('areaReposicaoEstoque').hidden = false;
        visibilidadeDosBotoes('inline', 'none', 'inline', 'inline', 'none');
        mostrarAviso("Achou no banco, pode alterar, excluir ou repor o estoque");
    } else {
        limparAtributos();
        carregarImagem(null);
        document.getElementById('areaReposicaoEstoque').hidden = true;
        visibilidadeDosBotoes('inline', 'inline', 'none', 'none', 'none');
        mostrarAviso("Não achou no banco, pode inserir");
    }
}

function inserir() {
    oQueEstaFazendo = 'inserindo';
    document.getElementById('areaReposicaoEstoque').hidden = true;
    bloquearAtributos(false);
    visibilidadeDosBotoes('none', 'none', 'none', 'none', 'inline');
    mostrarAviso("INSERINDO - Digite os atributos, escolha a imagem e clique em salvar");
}

function alterar() {
    oQueEstaFazendo = 'alterando';
    bloquearAtributos(false);
    visibilidadeDosBotoes('none', 'none', 'none', 'none', 'inline');
    mostrarAviso("ALTERANDO - Digite os atributos, mude a imagem (opcional) e clique em salvar");
}

function excluir() {
    bloquearAtributos(true);
    visibilidadeDosBotoes('none', 'none', 'none', 'none', 'inline');
    oQueEstaFazendo = 'excluindo';
    mostrarAviso("EXCLUINDO - Clique em salvar para confirmar a exclusão");
}

async function salvar() {
    const id_produto = document.getElementById("inputId_produto").value.trim();
    const nome = document.getElementById("inputNome").value.trim();
    const descricao = document.getElementById("inputDescricao").value.trim();
    const id_unidade_medida = document.getElementById("selectId_unidade_medida").value || null;
    const id_categoria = document.getElementById("selectId_categoria").value || null;
    const id_fornecedor = document.getElementById("selectId_Fornecedor").value || null;
    const estoque = Number(document.getElementById("inputQuantidade_estoque_produto").value) || 0;
    const preco = parseFloat(document.getElementById("inputPreco_unitario_produto").value) || 0.0;

    const dadosProduto = { codigo: id_produto, nome, descricao, id_unidade_medida, id_categoria, id_fornecedor, estoque, preco };

    if (!/^\d{1,18}$/.test(id_produto)) {
        mostrarAviso("Informe o código do produto (somente números, até 18 dígitos).");
        return;
    }
    if (oQueEstaFazendo !== 'excluindo') {
        const erroCampo =
            !nome ? "Informe o nome do produto." :
            nome.length > 100 ? "O nome pode ter no máximo 100 caracteres." :
            !id_categoria ? "Selecione a categoria." :
            !id_fornecedor ? "Selecione o fornecedor." :
            !id_unidade_medida ? "Selecione a unidade de medida." :
            !(preco >= 0) ? "Informe um preço válido." :
            (oQueEstaFazendo === 'inserindo' && id_unidade_medida !== 'KG' && !Number.isInteger(estoque))
                ? "Somente produtos vendidos em KG aceitam estoque decimal." : '';
        if (erroCampo) {
            mostrarAviso(erroCampo);
            return;
        }
    }

    // Lê a resposta do servidor para não mostrar "sucesso" quando houve erro.
    async function enviar(url, metodo, corpo) {
        const resposta = await fetch(url, {
            method: metodo,
            headers: corpo ? { 'Content-Type': 'application/json' } : undefined,
            body: corpo ? JSON.stringify(corpo) : undefined
        });
        const dados = await resposta.json().catch(() => ({}));
        if (!resposta.ok || dados.sucesso === false) {
            throw new Error(dados.mensagem || `Erro ${resposta.status} no servidor.`);
        }
        return dados;
    }

    let mensagemFinal = '';
    try {
        if (oQueEstaFazendo === 'inserindo') {
            await enviar(`${URL_API}/produto`, 'POST', dadosProduto);
            const erroImg = await uploadImagemParaServidor(id_produto);
            mensagemFinal = erroImg ? `Produto inserido, mas a imagem não foi salva: ${erroImg}` : "Inserido no Banco de Dados com sucesso!";
        } else if (oQueEstaFazendo === 'alterando') {
            await enviar(`${URL_API}/produto/${id_produto}`, 'PUT', dadosProduto);
            const erroImg = await uploadImagemParaServidor(id_produto);
            mensagemFinal = erroImg ? `Produto alterado, mas a imagem não foi salva: ${erroImg}` : "Alterado no Banco de Dados com sucesso!";
        } else if (oQueEstaFazendo === 'excluindo') {
            await enviar(`${URL_API}/produto/${id_produto}`, 'DELETE');
            mensagemFinal = "Excluído do Banco de Dados!";
        }

        visibilidadeDosBotoes('inline', 'none', 'none', 'none', 'none');
        limparAtributos();
        carregarImagem(null);
        document.getElementById("inputId_produto").value = "";
        mostrarAviso(mensagemFinal);
        listar();
    } catch (erro) {
        mostrarAviso(erro.message || "Erro ao efetuar operação no servidor.");
    }
}

let tabelaListagem = null;

function obterTabela() {
    if (tabelaListagem) return tabelaListagem;
    tabelaListagem = MercadoTabela.criar({
        container: document.getElementById('outputSaida'),
        titulo: 'Produtos cadastrados',
        textoVazio: 'Nenhum produto cadastrado.',
        busca: {
            rotulo: 'Pesquisar',
            placeholder: 'Código, nome ou descrição',
            campos: (l) => `${l.codigo} ${l.nome} ${l.descricao || ''}`
        },
        filtros: [
            { id: 'categoria', rotulo: 'Categoria', tipo: 'select', textoTodos: 'Todas', opcoes: [],
              testar: (l, v) => String(l.id_categoria) === v },
            { id: 'fornecedor', rotulo: 'Fornecedor', tipo: 'select', textoTodos: 'Todos', opcoes: [],
              testar: (l, v) => String(l.id_fornecedor) === v },
            { id: 'preco_min', rotulo: 'Preço mínimo (R$)', tipo: 'numero-min', placeholder: '0,00',
              testar: (l, v) => l.preco >= Number(v) },
            { id: 'preco_max', rotulo: 'Preço máximo (R$)', tipo: 'numero-max', placeholder: '0,00',
              testar: (l, v) => l.preco <= Number(v) },
            { id: 'estoque', rotulo: 'Estoque', tipo: 'select', textoTodos: 'Todos',
              opcoes: [{ valor: 'com', texto: 'Com estoque' }, { valor: 'baixo', texto: 'Estoque baixo (até 10)' }, { valor: 'zero', texto: 'Sem estoque' }],
              testar: (l, v) => v === 'com' ? l.estoque > 0 : v === 'zero' ? l.estoque <= 0 : l.estoque > 0 && l.estoque <= 10 }
        ],
        colunas: [
            { titulo: 'Código', chave: 'codigo', classe: 'col-id', ordenar: (l) => Number(l.codigo) },
            { titulo: 'Nome', chave: 'nome', ordenar: true,
              render: (l) => l.nome },
            { titulo: 'Categoria', chave: 'categoria_nome', ordenar: true },
            { titulo: 'Fornecedor', chave: 'fornecedor_nome', ordenar: true },
            { titulo: 'Un.', chave: 'id_unidade_medida', ordenar: true },
            { titulo: 'Estoque', chave: 'estoque', classe: 'col-num', ordenar: true,
              render: (l) => String(l.estoque).replace('.', ',') },
            { titulo: 'Preço', chave: 'preco', classe: 'col-num', ordenar: true,
              render: (l) => l.preco.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }
        ],
        acoes: [{
            texto: 'Selecionar',
            aoClicar: (linha) => {
                document.getElementById('inputId_produto').value = linha.codigo;
                procure();
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }
        }],
        ordenacao: { coluna: 1, direcao: 'asc' },
        porPagina: 10
    });
    return tabelaListagem;
}

async function listar() {
    const tabela = obterTabela();
    try {
        const [rp, rf, rc] = await Promise.all([
            fetch(`${URL_API}/produto/listar`),
            fetch(`${URL_API}/fornecedor/listar`),
            fetch(`${URL_API}/categoria/listar`)
        ]);
        const data = await rp.json();
        const datafornecedor = await rf.json();
        const datacategoria = await rc.json();

        if (!data.sucesso) {
            tabela.mostrarMensagem(data.mensagem || 'Erro ao listar produtos.');
            return;
        }

        const categorias = datacategoria.categorias || [];
        const fornecedores = datafornecedor.fornecedores || [];

        tabela.definirOpcoesFiltro('categoria', categorias.map((c) => ({ valor: c.id_categoria, texto: c.nome_categoria })));
        tabela.definirOpcoesFiltro('fornecedor', fornecedores.map((f) => ({ valor: f.id_fornecedor, texto: f.nome_fornecedor })));

        tabela.definirDados(data.produtos.map((p) => ({
            ...p,
            preco: Number(p.preco),
            estoque: Number(p.estoque),
            categoria_nome: (categorias.find((c) => c.id_categoria === p.id_categoria) || {}).nome_categoria || '—',
            fornecedor_nome: (fornecedores.find((f) => f.id_fornecedor === p.id_fornecedor) || {}).nome_fornecedor || '—'
        })));
    } catch (erro) {
        tabela.mostrarMensagem('Servidor offline ou sem permissão.');
    }
}

function cancelarOperacao() {
    limparAtributos();
    carregarImagem(null);
    bloquearAtributos(true);
    visibilidadeDosBotoes('inline', 'none', 'none', 'none', 'none');
    mostrarAviso("Cancelou a operação");
}

function mostrarAviso(mensagem) {
    document.getElementById("divAviso").textContent = mensagem;
}

function mostrarDadosProduto(p) {
    document.getElementById("inputId_produto").value = p.codigo;
    document.getElementById("inputNome").value = p.nome;
    document.getElementById("inputDescricao").value = p.descricao || "";
    document.getElementById("selectId_categoria").value = p.id_categoria || "";
    document.getElementById("selectId_unidade_medida").value = p.id_unidade_medida || "";
    document.getElementById("selectId_Fornecedor").value = p.id_fornecedor || "";
    document.getElementById("inputQuantidade_estoque_produto").value = p.estoque;
    document.getElementById("inputPreco_unitario_produto").value = p.preco;
    bloquearAtributos(true);
}

function limparAtributos() {
    produto = null;
    oQueEstaFazendo = '';
    document.getElementById("inputNome").value = "";
    document.getElementById("inputDescricao").value = "";
    document.getElementById("selectId_categoria").value = "";
    document.getElementById("selectId_Fornecedor").value = "";
    document.getElementById("selectId_unidade_medida").value = "";
    document.getElementById("inputQuantidade_estoque_produto").value = "";
    document.getElementById("inputPreco_unitario_produto").value = "";
    document.getElementById("inputImagem").value = "";
    const campoReposicao = document.getElementById('inputQuantidadeReposicao');
    if (campoReposicao) campoReposicao.value = '';
    const areaReposicao = document.getElementById('areaReposicaoEstoque');
    if (areaReposicao) areaReposicao.hidden = true;
    bloquearAtributos(true);
}

function bloquearAtributos(soLeitura) {
    document.getElementById("inputId_produto").readOnly = !soLeitura;
    document.getElementById("inputNome").readOnly = soLeitura;
    document.getElementById("inputDescricao").readOnly = soLeitura;
    document.getElementById("selectId_categoria").disabled = soLeitura;
    document.getElementById("selectId_Fornecedor").disabled = soLeitura;
    document.getElementById("selectId_unidade_medida").disabled = soLeitura;
    // O estoque pode ser informado ao inserir, mas depois só muda pela ação de reposição.
    document.getElementById("inputQuantidade_estoque_produto").readOnly =
        soLeitura || oQueEstaFazendo !== 'inserindo';
    document.getElementById("inputPreco_unitario_produto").readOnly = soLeitura;
}

function visibilidadeDosBotoes(btP, btI, btA, btE, btS) {
    document.getElementById("btProcure").style.display = btP;
    document.getElementById("btInserir").style.display = btI;
    document.getElementById("btAlterar").style.display = btA;
    document.getElementById("btExcluir").style.display = btE;
    document.getElementById("btSalvar").style.display = btS;
    document.getElementById("btCancelar").style.display = btS;
}

async function reporEstoque() {
    const id = document.getElementById('inputId_produto').value.trim();
    const campo = document.getElementById('inputQuantidadeReposicao');
    const quantidade = Number(campo.value);

    if (!/^\d{1,18}$/.test(id)) {
        mostrarAviso('Pesquise um produto antes de repor o estoque.');
        return;
    }

    if (!Number.isFinite(quantidade) || quantidade <= 0 || Math.abs(quantidade * 1000 - Math.round(quantidade * 1000)) > 1e-6) {
        mostrarAviso('Informe uma quantidade positiva com até três casas decimais.');
        campo.focus();
        return;
    }

    const botao = document.getElementById('btReporEstoque');
    botao.disabled = true;
    botao.textContent = 'Repondo...';

    try {
        const resposta = await fetch(`${URL_API}/produto/${id}/repor-estoque`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ quantidade })
        });
        const dados = await resposta.json();

        if (!resposta.ok || !dados.sucesso) {
            throw new Error(dados.mensagem || 'Não foi possível repor o estoque.');
        }

        document.getElementById('inputQuantidade_estoque_produto').value = dados.produto.estoque;
        campo.value = '';
        produto = dados.produto;
        mostrarAviso(dados.mensagem || 'Estoque reposto com sucesso!');
        await listar();
    } catch (erro) {
        console.error('Erro ao repor estoque:', erro);
        mostrarAviso(erro.message || 'Erro ao comunicar com o servidor.');
    } finally {
        botao.disabled = false;
        botao.textContent = 'Repor estoque';
    }
}
