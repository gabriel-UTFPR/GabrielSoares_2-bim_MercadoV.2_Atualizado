# 🛒 Mercado V.2

Supermercado virtual full-stack, com **loja online para clientes**, **painel administrativo para o gerente** e **caixa físico para o operador**. Projeto acadêmico (4º bimestre) desenvolvido em JavaScript puro no frontend, Node.js + Express no backend e PostgreSQL como banco de dados.

## 📋 Sumário

- [Funcionalidades](#-funcionalidades)
- [Tecnologias](#-tecnologias)
- [Estrutura do projeto](#-estrutura-do-projeto)
- [Como rodar o projeto (passo a passo)](#-como-rodar-o-projeto-passo-a-passo)
- [Perfis de acesso e usuários de teste](#-perfis-de-acesso-e-usuários-de-teste)
- [Telas do sistema](#-telas-do-sistema)
- [Modelo de dados](#-modelo-de-dados)
- [Rotas da API](#-rotas-da-api)
- [Regras de negócio importantes](#-regras-de-negócio-importantes)
- [Solução de problemas](#-solução-de-problemas)
- [Scripts de teste](#-scripts-de-teste)

---

## ✨ Funcionalidades

**Área do cliente**
- Cadastro com confirmação por e-mail e login com código de verificação (2 etapas)
- Recuperação de senha por código enviado ao e-mail
- Loja com pesquisa, filtros (categoria, fornecedor, faixa de preço) e ordenação
- Página individual de produto
- Carrinho e checkout em etapas: endereço → revisão → pagamento → pedido finalizado
- Cálculo de frete por distância (CEP → coordenadas → rota), válido para **Campo Mourão/PR**
- Formas de pagamento: PIX, crédito, débito, dinheiro e vale-refeição
- Histórico de "Meus pedidos"
- "Minha conta" com edição de dados e **foto de perfil** (JPG, PNG ou WEBP, até 5 MB)
- Tema claro/escuro (segue o dispositivo na 1ª visita e guarda a escolha manual)

**Área do gerente**
- CRUDs de pessoas, clientes, funcionários, cargos, categorias, fornecedores, unidades de medida e produtos
- Upload de imagem de produto e reposição de estoque
- Gerenciamento de pedidos (listar, consultar e atualizar status)

**Caixa físico**
- Venda por código do produto, com identificação opcional do cliente por CPF
- "Consumidor final" (CPF `00000000000`) quando o CPF não é informado
- Uma única forma de pagamento por venda, cálculo de troco e comprovante

**Segurança**
- Senhas armazenadas com hash `bcrypt` (`pgcrypto`)
- Códigos de verificação armazenados apenas como hash (HMAC-SHA256), com expiração de 5 minutos e limite de tentativas
- Sessões por cookie, com token em hash no banco
- Permissões por perfil (cliente, gerente, caixa) conferidas no backend a cada requisição
- Fotos de clientes não são públicas: só são entregues por rota autenticada

---

## 🛠 Tecnologias

| Camada | Tecnologias |
|---|---|
| Frontend | HTML5, CSS3, JavaScript puro (Vanilla JS) |
| Backend | Node.js, Express |
| Banco de dados | PostgreSQL (extensão `pgcrypto`) |
| Bibliotecas | `pg`, `dotenv`, `cors`, `cookie-parser`, `multer`, `sharp`, `nodemailer` |
| Ferramenta de desenvolvimento | `nodemon` |
| Serviços externos (frete) | BrasilAPI (CEP), Nominatim/OpenStreetMap (coordenadas), OSRM (rota) |

---

## 📁 Estrutura do projeto

```
Mercado-V2/
├── backend/
│   ├── server.js                  # Ponto de entrada (API + serve o frontend)
│   ├── database.js                # Pool de conexão com o PostgreSQL
│   ├── .env                       # Variáveis de ambiente (NÃO versionar)
│   ├── config/                    # Dados do estabelecimento e regras de imagens
│   ├── controllers/               # Regras de cada módulo (auth, produto, caixa, pedido...)
│   ├── middlewares/               # Autenticação e autorização (cliente, gerente, caixa)
│   ├── routes/                    # Definição das rotas da API
│   ├── services/                  # E-mail, código de verificação, sessão, frete, foto de perfil
│   ├── utils/                     # Utilitários (erros)
│   └── testar*.js                 # Scripts de diagnóstico (banco, e-mail, códigos)
├── frontend/
│   ├── login/                     # Login (com código por e-mail)
│   ├── cadastro/                  # Criação de conta
│   ├── recuperacao/               # Recuperação de senha
│   ├── visaoCliente/
│   │   ├── loja/                  # Loja e página de produto
│   │   ├── checkout/              # endereco → revisao → pagamento → finalizado
│   │   ├── meusPedidos/           # Histórico de pedidos
│   │   └── minhaConta/            # Dados pessoais e foto de perfil
│   ├── visaoGerente/              # menu, pessoa, produto, categoria, fornecedor,
│   │                              # cargo, unidade_medida e pedido
│   ├── visaoCaixa/                # Caixa físico
│   └── compartilhado/             # base.js, tabela.js, avatar.js, tema.js, tema.css
├── imagens_produtos/              # Imagens dos produtos (<codigo>.png) — públicas
├── imagens_clientes/              # Fotos de perfil (<cpf>.png) — acesso autenticado
├── documentacao/
│   └── Mercado_V2.sql             # Script completo: tabelas, triggers e dados iniciais
├── package.json
└── README.md
```

> O backend serve o frontend inteiro. Você só precisa subir **um** servidor (porta 3001 por padrão).

---

## 🚀 Como rodar o projeto (passo a passo)

### Pré-requisitos

| Item | Versão recomendada | Observação |
|---|---|---|
| [Node.js](https://nodejs.org/) | 18.17+ (ou 20+) | Exigido pela biblioteca `sharp` |
| [PostgreSQL](https://www.postgresql.org/download/) | 13+ | Precisa estar instalado e em execução |
| Conta de e-mail com SMTP | — | Necessária para o **login**, que envia um código por e-mail (veja o passo 4) |
| Git (opcional) | — | Para clonar o repositório |

Confira as versões instaladas:

```bash
node --version
npm --version
psql --version
```

### Passo 1 — Obter o projeto

```bash
git clone <url-do-repositorio>
cd Mercado-V2
```

Se recebeu o projeto em `.zip`, extraia e entre na pasta `Mercado-V2` (a que contém o `package.json`).

### Passo 2 — Instalar as dependências

Na **raiz** do projeto (onde está o `package.json`):

```bash
npm install
```

### Passo 3 — Criar o banco de dados

1. Crie o banco no PostgreSQL (o nome pode ser outro, desde que você use o mesmo no `.env`):

   ```bash
   psql -U postgres -c "CREATE DATABASE mercado_v2;"
   ```

2. Execute o script completo, que cria as tabelas, triggers e os dados iniciais:

   ```bash
   psql -U postgres -d mercado_v2 -f documentacao/Mercado_V2.sql
   ```

   > ⚠️ **Atenção:** o início do script executa `DROP TABLE ... CASCADE`. Ele **apaga todos os dados** dessas tabelas antes de recriá-las. Rode apenas em um banco que possa ser reiniciado.

   > 💡 Se preferir, abra o arquivo no **pgAdmin** (Query Tool) ou no **DBeaver** e execute o script inteiro.

3. O script habilita a extensão `pgcrypto` (usada nas senhas). Se aparecer erro de permissão, rode com um usuário administrador (ex.: `postgres`).

### Passo 4 — Configurar as variáveis de ambiente

Crie o arquivo `backend/.env` com o conteúdo abaixo, ajustando os valores:

```env
# ===== Banco de dados =====
DB_HOST=localhost
DB_PORT=5432
DB_NAME=mercado_v2
DB_USER=postgres
DB_PASSWORD=sua_senha_do_postgres

# ===== Servidor =====
PORT=3001

# ===== Envio de e-mail (SMTP) =====
# Exemplo com Gmail (use uma "Senha de app", não a senha da conta)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=seu_email@gmail.com
SMTP_PASS=sua_senha_de_app

# ===== Segredos (use textos longos e aleatórios) =====
CODIGO_VERIFICACAO_SECRET=troque_por_um_texto_longo_e_aleatorio
FRETE_SECRET=troque_por_outro_texto_longo_e_aleatorio

# ===== Opcionais =====
TESTE_EMAIL=seu_email@gmail.com
ESTABELECIMENTO_NOME=Mercado V.2
ESTABELECIMENTO_CNPJ=
ESTABELECIMENTO_ENDERECO=
```

**Variáveis obrigatórias:** `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` e `DB_PASSWORD` (sem elas o servidor nem inicia). As de SMTP e os segredos são necessários para login, cadastro, recuperação de senha e frete.

Para gerar segredos aleatórios:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

**Como obter a senha de app do Gmail:** ative a verificação em duas etapas na sua conta Google e gere uma "Senha de app" em *Conta Google → Segurança → Senhas de app*. Use essa senha em `SMTP_PASS`.

> 🔒 **Nunca envie o `.env` para o GitHub nem o compartilhe.** Ele já está no `.gitignore`. Se algum dia ele foi enviado a alguém, gere novas senhas de app e novos segredos.

### Passo 5 — Preparar o e-mail da conta de teste

O login **sempre envia um código de 6 dígitos por e-mail**. Os usuários do script de dados iniciais usam e-mails fictícios (como `joao@email.com`), então você não receberia o código. Troque o e-mail de uma conta pelo seu:

```sql
UPDATE public.pessoa
SET email_pessoa = 'seu_email@gmail.com'
WHERE cpf_pessoa = '10000000361';  -- Maria Santos (cliente)
```

Para testar o painel do gerente, faça o mesmo com a pessoa de CPF `16175628900` (funcionário com cargo **Gerente**) ou com qualquer outra que tenha o cargo desejado.

> ℹ️ O e-mail é único por pessoa (`UNIQUE`), então use o seu em **uma** conta de cada vez.

### Passo 6 — Iniciar o servidor

```bash
npm start
```

Para desenvolvimento, com reinício automático ao salvar arquivos:

```bash
npm run dev
```

Se tudo estiver certo, o terminal mostrará:

```
=================================
Servidor executando na porta 3001
Banco de Dados conectado com sucesso!
=================================
```

### Passo 7 — Acessar o sistema

Abra no navegador:

| Endereço | O que abre |
|---|---|
| `http://localhost:3001/` | Loja (página inicial) |
| `http://localhost:3001/login/login.html` | Login |
| `http://localhost:3001/cadastro/cadastro.html` | Criar conta |

> Use sempre o endereço `http://localhost:3001`. **Não abra os `.html` direto pelo explorador de arquivos** (`file://`), pois os cookies de sessão e as chamadas à API não funcionarão.

### Passo 8 — Fazer o primeiro login

1. Acesse a tela de login e informe o e-mail e a senha de uma conta de teste (veja a tabela abaixo).
2. Digite o **código de 6 dígitos** que chegou ao seu e-mail (expira em 5 minutos).
3. Se a conta tiver mais de um perfil (ex.: gerente ou operador de caixa), escolha o acesso desejado.
4. Você será levado à loja, ao menu do gerente ou ao caixa, conforme o perfil.

---

## 👥 Perfis de acesso e usuários de teste

Todos os usuários criados pelo script de dados iniciais usam a senha **`Mercado123!`**.

| Perfil | Como a conta é identificada | Acessa |
|---|---|---|
| **Cliente** | Pessoa cadastrada na tabela `cliente` | Loja, carrinho, checkout, meus pedidos, minha conta |
| **Gerente** | Funcionário com cargo **Gerente** | Menu administrativo, todos os CRUDs, pedidos e caixa |
| **Operador de caixa** | Funcionário com cargo **Operador de Caixa** | Caixa físico |

Algumas contas do script (todas com a senha `Mercado123!`):

| Nome | E-mail | CPF | Perfil |
|---|---|---|---|
| Maria Santos | `maria@email.com` | `10000000361` | Cliente |
| João Oliveira | `joao@email.com` | `10000000280` | Cliente |
| Mateus Ribeiro | `mateus@email.com` | `10000001252` | Funcionário (Operador de Caixa) |
| Larissa Mendes | `larissa@email.com` | `10000001333` | Funcionário (Repositor) |
| Consumidor Final | — | `00000000000` | Usado no caixa (sem login) |

> O gerente do script é o funcionário de CPF `16175628900`. Ele **não** está cadastrado como cliente: ao entrar, poderá escolher entre o acesso de gerente, de caixa ou cadastrar-se como cliente para usar a loja. Veja os e-mails e demais contas diretamente na tabela `pessoa`.

Você também pode **criar uma conta nova** em `/cadastro/cadastro.html`: o sistema envia um código de confirmação ao e-mail informado antes de ativar o cadastro.

---

## 🖥 Telas do sistema

| Módulo | Caminho (a partir de `http://localhost:3001`) |
|---|---|
| Loja | `/visaoCliente/loja/loja.html` |
| Página do produto | `/visaoCliente/loja/produto.html` |
| Checkout – endereço | `/visaoCliente/checkout/endereco/endereco.html` |
| Checkout – revisão | `/visaoCliente/checkout/revisao/revisao.html` |
| Checkout – pagamento | `/visaoCliente/checkout/pagamento/pagamento.html` |
| Pedido finalizado | `/visaoCliente/checkout/finalizado/finalizado.html` |
| Meus pedidos | `/visaoCliente/meusPedidos/pedidos.html` |
| Minha conta | `/visaoCliente/minhaConta/conta.html` |
| Menu do gerente | `/visaoGerente/menu/menu.html` |
| CRUD de pessoas | `/visaoGerente/pessoa/pessoa.html` |
| CRUD de produtos | `/visaoGerente/produto/produto.html` |
| CRUD de categorias | `/visaoGerente/categoria/categoria.html` |
| CRUD de fornecedores | `/visaoGerente/fornecedor/fornecedor.html` |
| CRUD de cargos | `/visaoGerente/cargo/cargo.html` |
| CRUD de unidades de medida | `/visaoGerente/unidade_medida/unidade_medida.html` |
| Gerenciamento de pedidos | `/visaoGerente/pedido/pedido.html` |
| Caixa físico | `/visaoCaixa/caixa.html` |

---

## 🗄 Modelo de dados

O banco possui 15 tabelas. `pessoa` é a entidade central: `cliente` e `funcionario` são especializações dela (relação 1:1, com a chave estrangeira também sendo chave primária), então uma mesma pessoa pode ser cliente, funcionário, ambos ou nenhum.

```mermaid
erDiagram
    PESSOA ||--o| CLIENTE : "pode ser"
    PESSOA ||--o| FUNCIONARIO : "pode ser"
    CARGO ||--o{ FUNCIONARIO : "ocupa"
    CATEGORIA ||--o{ PRODUTO : "classifica"
    FORNECEDOR ||--o{ PRODUTO : "fornece"
    UNIDADE_MEDIDA ||--o{ PRODUTO : "mede"
    CLIENTE ||--o{ PEDIDO : "realiza"
    FUNCIONARIO ||--o{ PEDIDO : "opera no caixa"
    ENDERECO_PEDIDO ||--o{ PEDIDO : "entrega em"
    PEDIDO ||--|{ ITEM_PEDIDO : "contém"
    PRODUTO ||--o{ ITEM_PEDIDO : "é vendido em"
    PESSOA ||--o{ SESSAO : "possui"
    PESSOA ||--o{ RECUPERACAO_SENHA : "solicita"

    PESSOA {
        varchar cpf_pessoa PK
        varchar nome_pessoa
        date data_nascimento_pessoa
        varchar endereco_pessoa
        varchar email_pessoa UK
        varchar senha_hash
    }
    CLIENTE {
        varchar pessoa_cpf_pessoa PK_FK
        numeric renda_cliente
        date data_cadastro_cliente
    }
    FUNCIONARIO {
        varchar pessoa_cpf_pessoa PK_FK
        numeric salario_funcionario
        integer cargo_id_cargo FK
    }
    PRODUTO {
        bigint codigo PK
        varchar nome
        text descricao
        numeric preco
        numeric estoque
        integer id_categoria FK
        integer id_fornecedor FK
        varchar id_unidade_medida FK
    }
    PEDIDO {
        serial id_pedido PK
        varchar cliente_cpf FK
        integer endereco_id FK
        varchar status_pedido
        varchar forma_pagamento
        numeric valor_total
        numeric valor_frete
        varchar origem
        varchar operador_cpf FK
    }
    ITEM_PEDIDO {
        serial id_item_pedido PK
        integer pedido_id FK
        bigint produto_id FK
        numeric quantidade
        numeric preco_unitario
    }
```

### Descrição das tabelas

| Tabela | Descrição |
|---|---|
| `pessoa` | Cadastro geral de pessoas físicas (CPF, nome, e-mail, senha em hash) |
| `cliente` | Dados adicionais de quem é cliente (renda, data de cadastro) |
| `funcionario` | Dados adicionais de quem é funcionário (salário e cargo) |
| `cargo` | Cargos (Gerente, Operador de Caixa, Repositor etc.) |
| `categoria` | Categorias de produtos |
| `fornecedor` | Fornecedores dos produtos |
| `unidade_medida` | Unidades de medida (ex.: UN, KG) |
| `produto` | Produtos, identificados por `codigo`, com nome, descrição, preço e estoque |
| `endereco_pedido` | Endereço de entrega de cada pedido online |
| `pedido` | Pedidos online (`ONLINE`) e vendas do caixa (`CAIXA`) |
| `item_pedido` | Itens de cada pedido, com o preço da época da compra |
| `sessao` | Sessões de login ativas (token em hash) |
| `codigo_verificacao` | Códigos enviados por e-mail (ativação, login e recuperação) |
| `cadastro_pendente` | Cadastros aguardando confirmação por e-mail |
| `recuperacao_senha` | Autorizações temporárias para redefinir senha |

### Triggers do banco

| Trigger | Função |
|---|---|
| `item_pedido_validar_estoque` | Impede itens com quantidade maior que o estoque |
| `item_pedido_atualizar_valor_total` | Recalcula o total do pedido ao alterar itens |
| `pedido_baixar_estoque_ao_pagar` | Baixa o estoque quando o pedido é pago |
| `pedido_devolver_estoque_ao_cancelar` | Devolve o estoque quando o pedido é cancelado |

---

## 🔌 Rotas da API

URL base: `http://localhost:3001`. As respostas seguem o padrão `{ "sucesso": true|false, "mensagem": "...", ...dados }`.

Legenda de acesso: 🌐 público · 🔑 logado · 👤 cliente · 👔 gerente · 🧾 caixa ou gerente

### Autenticação (`/auth`)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| POST | `/auth/cadastro` | 🌐 | Inicia o cadastro de cliente e envia o código |
| POST | `/auth/validar-cadastro` | 🌐 | Confirma o código e ativa o cadastro |
| POST | `/auth/reenviar-codigo-cadastro` | 🌐 | Reenvia o código de ativação |
| POST | `/auth/login` | 🌐 | Valida e-mail e senha e envia o código por e-mail |
| POST | `/auth/validar-login` | 🌐 | Valida o código de login |
| POST | `/auth/escolher-acesso` | 🌐 | Escolhe o perfil de acesso (cliente, gerente ou caixa) |
| POST | `/auth/trocar-acesso` | 🔑 | Troca de perfil durante a sessão |
| GET | `/auth/minha-sessao` | 🔑 | Dados da sessão atual |
| POST | `/auth/logout` | 🔑 | Encerra a sessão |
| POST | `/auth/recuperar-senha` | 🌐 | Envia o código de recuperação |
| POST | `/auth/validar-codigo-recuperacao` | 🌐 | Valida o código de recuperação |
| POST | `/auth/redefinir-senha` | 🌐 | Define a nova senha |

### Produtos (`/produto`)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/produto/listar` | 🌐 | Lista os produtos |
| GET | `/produto/:id` | 🌐 | Busca um produto pelo código |
| POST | `/produto` | 👔 | Cria um produto |
| PUT | `/produto/:id` | 👔 | Altera um produto |
| POST | `/produto/:id/repor-estoque` | 👔 | Repõe o estoque |
| POST | `/produto/upload/:id` | 👔 | Envia a imagem do produto (`multipart/form-data`, campo `imagem`) |
| DELETE | `/produto/:id` | 👔 | Exclui um produto |

### Categoria, Fornecedor e Unidade de medida

Os três seguem o mesmo padrão (`/categoria`, `/fornecedor`, `/unidade_medida`):

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/<recurso>/listar` | 🌐 | Lista todos |
| GET | `/<recurso>/:id` | 👔 | Busca por ID |
| POST | `/<recurso>` | 👔 | Cria |
| PUT | `/<recurso>/:id` | 👔 | Altera |
| DELETE | `/<recurso>/:id` | 👔 | Exclui |

### Cargo (`/cargo`)

Mesmo padrão acima, porém **todas** as rotas (inclusive `/cargo/listar`) exigem 👔 gerente.

### Pessoa, Cliente e Funcionário (`/pessoa`, `/cliente`, `/funcionario`)

Todas as rotas exigem 👔 gerente.

| Método | Rota | Descrição |
|---|---|---|
| GET | `/pessoa`, `/cliente`, `/funcionario` | Lista |
| GET | `/<recurso>/:id` | Busca pelo CPF |
| POST | `/<recurso>` | Cria |
| PUT | `/<recurso>/:id` | Altera |
| DELETE | `/<recurso>/:id` | Exclui |

### Área do cliente (`/cliente-area`)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/cliente-area/pedidos` | 🔑 | Meus pedidos |
| GET | `/cliente-area/dados` | 🔑 | Meus dados |
| PUT | `/cliente-area/dados` | 🔑 | Atualiza meus dados |
| GET | `/cliente-area/foto` | 🔑 | Obtém a foto de perfil |
| PUT | `/cliente-area/foto` | 🔑 | Envia a foto de perfil |
| DELETE | `/cliente-area/foto` | 🔑 | Remove a foto de perfil |

### Checkout (`/frete`, `/endereco-pedido`, `/pedido`)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| POST | `/frete/calcular` | 👤 | Calcula o frete a partir do CEP e gera o token de frete |
| GET | `/endereco-pedido/ultimo` | 👤 | Busca o último endereço usado pelo cliente |
| POST | `/pedido/finalizar` | 🔑 | Finaliza a compra e cria o pedido |

### Pedidos – gerente (`/pedido-admin`)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/pedido-admin` | 👔 | Lista os pedidos |
| GET | `/pedido-admin/:id` | 👔 | Detalha um pedido |
| PUT | `/pedido-admin/:id` | 👔 | Atualiza um pedido |

### Caixa (`/caixa`)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/caixa/produtos` | 🧾 | Busca produtos |
| GET | `/caixa/produtos/:codigo` | 🧾 | Busca produto pelo código |
| GET | `/caixa/clientes/:cpf` | 🧾 | Busca cliente pelo CPF |
| POST | `/caixa/vendas` | 🧾 | Registra uma venda |
| GET | `/caixa/vendas/:id` | 🧾 | Consulta uma venda (comprovante) |

### Imagens

| Rota | Descrição |
|---|---|
| `GET /imagens_produtos/<codigo>.png` | Imagem pública do produto |

---

## 📐 Regras de negócio importantes

- **Código do produto:** o identificador do produto é o `codigo` (não existe mais `id`). O antigo campo de descrição virou `nome`, e `descricao` guarda informações adicionais.
- **Estoque:** baixa automática quando o pedido é pago e devolução automática quando é cancelado (triggers no banco). Aceita até 3 casas decimais (produtos vendidos por peso).
- **Pagamento:** PIX, crédito, débito, dinheiro ou vale-refeição. No caixa, **apenas uma forma de pagamento por venda** (sem pagamento dividido).
- **Descontos:** não existem nesta versão.
- **Frete:** `R$ 5,00` de taxa fixa + `R$ 1,50` por km, calculado a partir do CEP de origem da loja. Atende somente **Campo Mourão/PR** (raio máximo de 20 km em linha reta). O token de frete vale 15 minutos para concluir o checkout.
- **Imagens:** ficam em pastas, não no banco. Produtos: `imagens_produtos/<codigo>.png`. Clientes: `imagens_clientes/<cpf>.png`. Formatos aceitos: JPG, JPEG, PNG e WEBP, até 5 MB; o `sharp` converte e padroniza o arquivo. Sem foto, o avatar mostra a primeira letra do nome.
- **Consumidor final:** o CPF `00000000000` existe como pessoa e cliente para vendas de caixa sem identificação.
- **Sessão:** cookie com validade de 30 dias; códigos de verificação expiram em 5 minutos.

---

## 🧰 Solução de problemas

| Problema | Causa provável | Solução |
|---|---|---|
| `A variável de ambiente 'DB_...' não está definida` | `.env` ausente ou incompleto | Crie `backend/.env` conforme o Passo 4 |
| `Falha na conexão com o banco de dados` | PostgreSQL parado, ou credenciais/nome do banco errados | Inicie o PostgreSQL e confira `DB_*` no `.env` |
| `function crypt(...) does not exist` / erro de `pgcrypto` | Extensão não instalada | Rode `CREATE EXTENSION pgcrypto;` no banco como administrador |
| Login retorna "Verifique o serviço de e-mail" | SMTP não configurado ou senha de app inválida | Confira `SMTP_*` e rode `node backend/testarEmail.js` |
| O código do login nunca chega | O e-mail da conta no banco é fictício | Faça o `UPDATE` do Passo 5 e confira a caixa de spam |
| `E-mail ou senha incorretos` com conta de teste | Senha diferente de `Mercado123!` ou banco não reiniciado pelo script | Reexecute o `Mercado_V2.sql` |
| Frete não calcula | Sem internet, CEP de outra cidade ou limite do Nominatim (1 consulta/segundo) | Verifique a conexão e use um CEP de Campo Mourão/PR |
| Erro ao instalar o `sharp` | Versão antiga do Node | Atualize para Node 18.17+ ou 20+ |
| `EADDRINUSE: porta 3001` | Porta já em uso | Mude `PORT` no `.env` ou encerre o outro processo |
| Página abre sem estilo / login não mantém sessão | Arquivo aberto por `file://` | Acesse sempre por `http://localhost:3001` |
| `index.html` da raiz redireciona para uma página inexistente | O redirecionamento aponta para `frontend/menu.html`, que não existe mais | Use `http://localhost:3001/` (a loja) ou ajuste o `index.html` |

### Usando o Live Server (VS Code)

Não é necessário, mas se preferir abrir o frontend pelo Live Server (porta **5500**), mantenha o backend rodando na 3001. O `base.js` e o CORS do servidor já estão preparados para `127.0.0.1:5500` e `localhost:5500`.

---

## 🧪 Scripts de teste

Scripts de diagnóstico dentro de `backend/` (rode a partir da raiz do projeto):

| Comando | O que testa |
|---|---|
| `node backend/testarBanco.js` | Conexão com o banco e schema em uso |
| `node backend/testarEmail.js` | Conexão com o servidor SMTP |
| `node backend/testarEnvioEmail.js` | Envio de um e-mail de teste (edite o destinatário no arquivo antes) |
| `node backend/testarCodigo.js` | Geração e envio de um código de verificação (usa `TESTE_EMAIL`) |
| `node backend/testarValidacaoCodigo.js` | Fluxo interativo de envio e validação de código |

---

## 📄 Licença e autoria

Projeto acadêmico desenvolvido por **Gabriel Soares** (4º bimestre).