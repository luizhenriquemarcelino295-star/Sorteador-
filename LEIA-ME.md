# Sorteio Especial — WincashBR + 2M

Sistema completo de sorteio: tela de apresentação para telão, painel administrativo,
gerenciamento de participantes e prêmios, histórico com exportação e uma experiência
de sorteio com animações, sons e celebração.

## Como iniciar

1. Dê dois cliques em **`INICIAR-SORTEIO.bat`**.
2. O navegador abre em `http://127.0.0.1:8080`.
3. No primeiro acesso ao **Painel**, crie a senha de administrador.

Requisito: Python 3.9 ou superior (nenhuma biblioteca extra é necessária).

- O sistema funciona **somente neste computador** (endereço 127.0.0.1). Não usa internet,
  hospedagem nem servidor externo.
- **Mantenha aberta a janela preta** que aparece ao iniciar: ela é o sistema rodando.
  Fechar a janela encerra o sistema. Para voltar, basta abrir o `.bat` de novo.
- Clicar no `.bat` com o sistema já aberto não gera erro: apenas abre o navegador.
- Se a porta 8080 estiver ocupada por outro programa, o sistema usa automaticamente a
  próxima livre (8081, 8082...).
- Se a janela for fechada durante o uso, a tela mostra "Servidor indisponível" e
  reconecta sozinha assim que o sistema for iniciado de novo.

> Não abra o `index.html` diretamente: o sistema precisa do servidor local.

## Versão online (Vercel)

Hospedado na Vercel (ou outro site estático), o sistema funciona **sem o servidor Python**:
toda a lógica roda no navegador (`js/localdb.js`) e os dados ficam salvos **no navegador
de quem está usando** (IndexedDB).

- Use sempre o **mesmo computador e o mesmo navegador** para cadastrar e sortear; cada
  navegador tem os seus próprios dados (começa com os 56 participantes, o Kit WincashBR cadastrado e sem senha).
- Não use aba anônima: ao fechá-la, os dados são apagados. Limpar os dados de navegação
  do site também apaga tudo. Exporte o histórico (CSV/Excel) ao final do evento.
- O sorteio usa `crypto.getRandomValues` (gerador criptográfico do navegador) e o resultado
  é gravado antes da animação, como na versão local.
- `server.py`, `data/` e o `.bat` não são enviados para a Vercel (`.vercelignore`).

## Fluxo do evento

1. **Prêmios**: cadastre os produtos com foto (PNG com fundo transparente fica ainda melhor).
2. **Participantes**: os 56 funcionários já vêm cadastrados e vinculados aos 6 postos
   (Andradas 11, Chaminé 9, Mergulhão 9, Salvaterra 11, São João 8, Moreira 8).
   O posto é obrigatório no cadastro, e é possível filtrar a lista por posto. O mesmo nome
   não pode se repetir no mesmo posto, mas em postos diferentes é permitido (ex.: os dois
   "Rafael"). O posto aparece na roleta, na revelação do ganhador, no histórico e na exportação.
3. **Tela inicial**: deixe-a projetada no telão (`F` = tela cheia).
4. **INICIAR SORTEIO** (ou `Enter`): escolha o prêmio, pressione **SORTEAR AGORA** (`Espaço`).
5. Na revelação: **Confirmar resultado**, depois **Próximo sorteio**.

Atalhos no palco: `Espaço`/`Enter` = ação principal, `F` = tela cheia, `S` = som.

## Como o sorteio garante justiça

- O ganhador é definido **no servidor** por `secrets.randbelow`, o gerador criptográfico
  do sistema operacional, com probabilidade igual para cada participante apto.
- O resultado é **gravado antes** de a animação começar. A roleta apenas apresenta um
  resultado já registrado e não pode alterá-lo.
- Cada sorteio guarda o número, a data e o horário, quantos participantes concorreram,
  a lista exata de IDs concorrentes e o índice sorteado (auditoria).
- Por padrão, quem já ganhou não concorre de novo (configurável).
- Não existe anulação: cada resultado sorteado fica registrado em definitivo no histórico.
- Ao avançar para o **Próximo sorteio**, o resultado exibido é confirmado automaticamente.

## Dados

Tudo fica salvo na pasta `data/`:

- `data/sorteio.db`: banco SQLite (participantes, prêmios, histórico, configurações)
- `data/uploads/`: fotos dos prêmios e logotipos enviados

**Para fazer backup, copie a pasta `data/`.** Para recomeçar do zero (lista original de
participantes, sem histórico e sem senha), feche o sistema e apague a pasta `data/`.

Esqueceu a senha? Com o sistema fechado, execute:
`python -c "import sqlite3; c=sqlite3.connect('data/sorteio.db'); c.execute(\"DELETE FROM meta WHERE key='admin_password'\"); c.execute('DELETE FROM sessions'); c.commit()"`
No próximo acesso ao painel, uma nova senha será criada.

## Estrutura

```
server.py            servidor HTTP + API REST + SQLite (biblioteca padrão do Python)
index.html           ponto de entrada da aplicação
css/styles.css       design system (cores extraídas dos logotipos das marcas)
js/app.js            roteador
js/api.js            cliente da API
js/store.js          estado compartilhado
js/ui.js             componentes: toasts, modais, confirmações, upload de imagens
js/sound.js          efeitos sonoros sintetizados (Web Audio)
js/fx.js             confetes, faíscas e partículas
js/views/            telas (home, login, palco do sorteio, dashboard, participantes,
                     prêmios, histórico, configurações)
assets/logos/        logotipos (versões originais e claras para fundo escuro)
```
