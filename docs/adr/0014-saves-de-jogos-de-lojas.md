# 0014. Saves de jogos da Steam e da Epic: um só sincronizador por jogo

- Status: Aceito
- Data: 2026-12-23

## Contexto

A Steam e a Epic sincronizam o save de muitos jogos ao abrir e ao fechar. O app fazia o mesmo com qualquer jogo. Com os dois ligados, o app podia restaurar uma versão antiga, a loja enviá-la como a mais nova e o progresso recente se perder. Os jogos também eram abertos pelo executável, fora do controle da loja.

## Decisão

- Cada jogo de loja tem um só sincronizador, guardado no campo `nuvem`:
  - `loja`: a loja sincroniza. O app nunca grava no save ao abrir e não pergunta sobre conflitos. Ele guarda uma versão depois da partida e, antes de abrir, só se houver progresso local sem cópia e nenhuma versão mais nova na pasta.
  - `app`: o fluxo comum, das ADRs 0003 e 0012.
- O padrão é `loja` quando o catálogo do Ludusavi (`cloud`) ou o `remotecache.vdf` da conta indicam nuvem, e também quando não dá para saber. É `app` só quando o catálogo conhece o jogo e não indica nuvem. O usuário pode trocar.
- O jogo abre por `steam://rungameid/` ou `com.epicgames.launcher://apps/`. Como a loja cria o processo, o app acompanha os processos da pasta de instalação e espera até 5 minutos pelo primeiro. A restauração de versões e os envios são recusados com o jogo aberto, mesmo que tenha sido aberto direto pela loja.
- O vínculo fica em `settings` (`store:<id>`), em JSON, e não numa coluna nova: versões anteriores do app recusam um esquema mais novo de `library.db`.
- `catalog.db` ganha a tabela `cloud`. Catálogos antigos são remontados a partir do manifesto já baixado.
- Caminhos de save da Steam usam os marcadores `<steamAccountId>`, `<steamId64>` e `<storeGameId>`, resolvidos em cada PC.
- O app só lê os arquivos dos launchers.

## Alternativas

- Sincronizar sempre e perguntar em caso de diferença: o app não sabe o que a loja fará em seguida, e a resposta do usuário poderia ser desfeita por ela.
- Ignorar jogos com nuvem da loja: perderia o histórico de versões, que as lojas não oferecem.
- Abrir pelo executável: alguns jogos fecham e reabrem pela loja, e a nuvem dela pode não rodar.

## Consequências

- Com `loja`, a versão atual da pasta é a da última partida. Se outro PC usar `app` no mesmo jogo, ele recebe essa versão; a anterior fica em Versões. Por isso, a escolha deve ser igual em todos os PCs.
- Um jogo com o Steam Cloud desligado pelo usuário continua como `loja` até ele trocar.
- Versões do app anteriores a esta ignoram o vínculo: abrem o executável e sincronizam pelo fluxo comum.
- A importação vale só no Windows.
