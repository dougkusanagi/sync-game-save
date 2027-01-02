# Arquitetura

O Sync Game Save é um app de desktop (Windows; Linux a definir) que guarda e sincroniza os saves dos jogos com uma pasta de nuvem (OneDrive, Google Drive etc.). Ele não tem servidor próprio: a nuvem é só uma pasta comum, e a única conexão de rede do app é para a Steam, o catálogo de jogos e as atualizações.

```mermaid
flowchart LR
  usuario[Usuário] --> ui[Interface React + Vite<br/>src/]
  ui -- "bindings Wails e eventos<br/>jogo-estado, controle-acao,<br/>saves-estado, perfil-mudou, tela-cheia,<br/>na-bandeja" --> app[App Wails em Go<br/>main.go e app_*.go]
  cli[CLI sgs<br/>cmd/sgs] --> cli_pkg[internal/cli]
  cli_pkg --> core
  app --> core[Núcleo de sync<br/>internal/core]
  app --> catalog[Catálogo<br/>internal/catalog]
  app --> library[Biblioteca local<br/>internal/library]
  app --> perfil[Perfil do usuário<br/>internal/perfil]
  app --> ach[Conquistas<br/>internal/achievements]
  app --> lojas[Lojas<br/>internal/lojas]
  lojas -- "só leitura" --> launchers[(Arquivos da Steam<br/>e da Epic)]
  app -- "steam:// e<br/>com.epicgames.launcher://" --> launcher[Steam e Epic]
  launcher -- "abre o jogo" --> proc
  app --> pad[Controle<br/>internal/gamepad]
  app --> upd[Atualizador<br/>Wails + internal/atualizacao]
  core --> nuvem[(Pasta da nuvem<br/>SyncGameSave/)]
  core --> saves[(Pastas de save<br/>dos jogos)]
  core --> proc[Processos do jogo<br/>Job Objects no Windows]
  library --> libdb[(library.db)]
  perfil --> perfildb[(perfil.db)]
  perfil -- "um arquivo por PC" --> nuvem
  catalog --> catdb[(catalog.db<br/>FTS5)]
  catalog --> ludusavi[Manifesto do Ludusavi]
  ach --> steam[Steam]
  ach -- "só leitura" --> launchers
  upd --> release[Release no GitHub<br/>latest-wails.json assinado]
```

## Componentes

- **Interface** (`src/`): React + TypeScript + Vite, em português. Toda a ponte com o backend está em `src/api.ts`. Fora do app (navegador, testes), `src/mock` simula os dados.
- **App Wails** (`main.go`, `app_*.go`): expõe os serviços à interface (jogar, parar, versões, catálogo, varredura, primeiro backup, temas, conquistas, atualização), a bandeja, as notificações, o controle e o servidor de capas locais (`/capa/`, restrito à pasta `art`).
- **Vigia de saves** (`app_saves.go`): compara a cada minuto o save de cada jogo fechado com a pasta de sincronização, informa a interface e envia o que mudou fora do app ([ADR 0015](adr/0015-envio-automatico-e-conflito-ao-fechar.md)).
- **Núcleo de sync** (`internal/core`): caminhos portáteis com marcadores, índice e decisão em três vias, snapshots, trava com heartbeat entre PCs, reserva do jogo entre processos do mesmo PC, cópias de conflito do serviço de nuvem, diário de operações, acompanhamento e parada dos processos do jogo, descoberta de pastas de save.
- **Catálogo** (`internal/catalog`): converte o manifesto do Ludusavi em SQLite com FTS5; reconhece pastas de jogos e varre bibliotecas.
- **Biblioteca** (`internal/library`): `library.db` deste PC (jogos, configurações, tempo jogado, cache de conquistas). Fica fora da pasta da nuvem.
- **Perfil** (`internal/perfil`, `app_perfil.go`): `perfil.db` deste PC com o que vale em qualquer computador: tempo de jogo por PC e itens por jogo (a base para conquistas marcadas e notas, que ainda não têm tela). A cada minuto e depois de cada partida, junta os arquivos de `SyncGameSave/perfil/` e grava o deste PC ([ADR 0018](adr/0018-perfil-na-pasta-de-sincronizacao.md)).
- **Lojas** (`internal/lojas`, `app_lojas.go`): lê os jogos instalados pela Steam e pela Epic, sem gravar nada nelas, com o tamanho, a última partida e o tempo de jogo que a Steam informa. O app abre esses jogos pela loja e os acompanha pela pasta de instalação ([ADR 0014](adr/0014-saves-de-jogos-de-lojas.md), [ADR 0017](adr/0017-leitura-do-launcher-novo-da-epic.md)).
- **Espera pela loja e partidas** (`app_espera.go`, `app_partidas.go`): percebe quando a Steam espera uma resposta, permite desistir da espera e avisa de partidas que o app não viu terminar ([ADR 0021](adr/0021-espera-pela-loja-e-alerta-de-nuvem.md)).
- **Vigia da nuvem** (`app_nuvem.go`): confere a cada 5 minutos se o serviço de nuvem está aberto e enviando os saves ([ADR 0021](adr/0021-espera-pela-loja-e-alerta-de-nuvem.md)).
- **Descoberta do save** (`internal/catalog/motor.go`, `app_descobrir.go`, `app_steam_ficha.go`): deduz a pasta de save pelo motor do jogo ou pelo que mudou na partida, e consulta a ficha pública da Steam para saber se há Steam Cloud ([ADR 0019](adr/0019-descoberta-automatica-do-save.md)).
- **Conquistas** (`internal/achievements`, `app_achievements.go`): junta os arquivos da Steam neste PC com os provedores da internet (perfil público ou chave de API) e calcula a raridade ([ADR 0020](adr/0020-conquistas-dos-arquivos-da-steam.md)).
- **Controle** (`internal/gamepad`): botões viram as mesmas ações do teclado; leitura por XInput no Windows.
- **Atualização** (`internal/atualizacao`, `cmd/assinar`): manifesto assinado com Ed25519 que o atualizador do Wails confere antes de trocar o executável.
- **CLI** (`internal/cli`, `cmd/sgs`): o mesmo núcleo, sem interface.

## Dados que o usuário já tem

O app lê e grava os mesmos arquivos da versão anterior (Tauri/Rust): `library.db`, `catalog.db`, a pasta `state/`, a pasta `SyncGameSave/` na nuvem e a pasta de dados `%APPDATA%\com.syncgamesave.app`. Os testes em `internal/testdata/rust` confirmam essa compatibilidade.

## Decisões

Veja `docs/adr/`.
