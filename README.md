# sync-game-save

Launcher/HUB de jogos para PC que sincroniza o save com uma pasta de nuvem (OneDrive, Google Drive etc.) ao abrir e ao fechar cada jogo, sem perder saves.

![Início do Sync Game Save, com a arte do jogo em destaque, a origem do jogo, os botões Jogar e Detalhes, as conquistas, as abas de plataforma e a faixa de capas](.github/preview.png)

## Estado

As funções planejadas para a primeira geração do app estão prontas. O app usa Wails v3 (Go) + React (ver [ADR 0008](docs/adr/0008-stack-wails-go.md) e a [arquitetura](docs/architecture.md)). O backend Go tem o núcleo de sync (`internal/core`), o catálogo (`internal/catalog`), a biblioteca local (`internal/library`), o perfil do usuário (`internal/perfil`), as conquistas (`internal/achievements`), o controle (`internal/gamepad`), a CLI `sgs` (`cmd/sgs`) e os serviços do app (`app_*.go`). As telas: primeiro uso, Início (arte e conquistas do jogo em destaque e faixa de jogos, que começa pelos últimos jogados), Biblioteca (grade de capas com estado e ordenação), Conquistas (as últimas desbloqueadas e o progresso de cada jogo; cada jogo abre a sua lista completa), página do jogo (linha do tempo do save, conquistas e ajustes), adicionar jogo, Meu progresso, versões, conflito, configurações e Sobre. O menu do topo reúne o que não é jogar.

Cada jogo mostra de onde veio: Steam, Epic Games ou pasta. As abas de plataforma, no Início e na Biblioteca, filtram por essa origem; Z e X no teclado, ou LT e RT no controle, andam por elas. As abas só aparecem quando há jogos de mais de uma origem. No Início, as setas ou o primeiro clique escolhem o jogo; Enter ou o segundo clique abre. Na Biblioteca, um ícone no canto da capa indica a loja.

A busca fica no meio do topo, no Início e na Biblioteca. A tecla `/`, ou View no controle, leva a ela; os resultados aparecem na Biblioteca, e Esc limpa o texto. Os atalhos de jogar, abrir os detalhes e buscar aparecem dentro de cada botão ou campo. Em Conquistas, Z e X, ou LT e RT, trocam o filtro.

Q e E, ou LB e RB no controle, alternam entre Início, Biblioteca e Conquistas; 1, 2 e 3 vão direto a cada tela. O Início e a Biblioteca ordenam por última partida (padrão), instalação, tempo de jogo, conquistas, tamanho no disco ou nome; cada tela lembra a sua escolha. O atalho aparece junto ao seletor de ordenação. Pressione X no controle ou F no teclado para abrir a lista. No Início, a faixa mostra os 12 primeiros da ordem; na Biblioteca, cada jogo mostra o dado que a explica. Nos jogos da Steam, a última partida e o tempo incluem o que foi jogado fora do app.

Os sons da interface são sintetizados em `src/som.ts`, sem arquivos de áudio: cada ação tem o seu som, com pequenas variações, e os que se repetem em sequência ficam mais baixos. A música ambiente é composta na hora em `src/musica.ts`: peças de cerca de 2 minutos, com acordes, arpejo e melodia que mudam de uma para a outra. O volume e o liga/desliga ficam em Configurações e em Som, no menu do topo.

As artes de cada jogo (capa, fundo, logo e capa vertical) vêm da Steam CDN. Quando o catálogo não conhece o jogo, o app procura o nome na loja da Steam. Sem arte, o app mostra as iniciais do jogo sobre uma cor. As conquistas da Steam usam a conta em uso na Steam deste PC, sem chave de API: o app junta os arquivos que a Steam guarda aqui, que valem mesmo com o perfil fechado, e o perfil, quando ele é público. O que for encontrado fica guardado no app, e o que você desbloquear jogando fora dele aparece em até um minuto ([ADR 0020](docs/adr/0020-conquistas-dos-arquivos-da-steam.md)). Os temas trocam as cores e medidas da interface; o app traz o escuro (padrão) e o claro, e o menu do topo alterna entre os dois. A tela de adicionar jogo permite procurar jogos em uma pasta, revisar os resultados e selecionar os caminhos de save antes de adicioná-los. Depois de adicionar cada jogo, o app guarda a primeira cópia do save na pasta de sincronização, sem abrir o jogo. Ele recusa se o jogo estiver aberto ou se outro PC estiver jogando, e nunca restaura nem troca uma versão que já exista: nesse caso, a escolha fica para quando você abrir o jogo.

O menu do topo (tecla F1 ou R3 no controle) reúne adicionar jogo, sincronização, configurações, tema, som, tela cheia e comandos. Em Sincronização, ele mostra o estado real de cada jogo e envia os saves que mudaram neste PC (“Sincronizar tudo agora”, sem restaurar nem trocar versões). “Sair do app” só funciona quando nenhum jogo está aberto ou sincronizando.

Na tela de adicionar jogo, além de escolher pastas ou arquivos individuais de save, o app exibe o tamanho encontrado em cada caminho e avisa quando o catálogo indica dados no Registro do Windows (ainda não sincronizados). Quando o catálogo não indica onde o jogo salva, o botão “Descobrir onde o jogo salva” abre o jogo, espera ele fechar e lista as pastas com arquivos novos ou alterados, ignorando caches e logs. Nessa tela, o caminho só entra no jogo após a sua confirmação.

Se um jogo da biblioteca ficar sem pasta de save, o app tenta descobri-la sozinho: pelos arquivos do motor do jogo (GameMaker, Unity ou Unreal) ou, depois da partida, por uma pasta com o nome exato do jogo que acabou de ser gravada. Ele avisa, guarda a primeira cópia e nunca troca uma pasta que você indicou ([ADR 0019](docs/adr/0019-descoberta-automatica-do-save.md)).

Quando o save mudou neste PC e também na pasta de sincronização, o diálogo de conflito mostra a data de alteração, a quantidade de arquivos, o tamanho e o PC de origem de cada lado, mantendo o outro guardado em backup. O app também pergunta quando o save sumiu deste PC e quando o serviço de nuvem criou uma cópia de conflito ([ADR 0012](docs/adr/0012-base-ligada-a-pasta-e-conflitos-do-servico-de-nuvem.md)). Renomear um jogo não muda a pasta dele na nuvem.

Com o app aberto, mesmo só na bandeja, cada save é comparado com a pasta de sincronização a cada minuto. Um save que mudou fora do app (jogo aberto pelo atalho ou direto pela loja) é enviado sozinho depois de 2 minutos sem mudanças, desde que o jogo já tenha sido sincronizado neste PC, esteja fechado e nenhum arquivo do save tenha sumido. O Início também mostra quando outro PC enviou um save mais novo. Se outro PC enviar um save durante a sua partida, o app não troca nada e pergunta qual manter ([ADR 0015](docs/adr/0015-envio-automatico-e-conflito-ao-fechar.md)).

Quando o último save não chegou à pasta de sincronização, o jogo aparece como "Save não enviado" e o topo avisa quantos jogos precisam de atenção; o botão "Enviar agora" faz o envio sem abrir o jogo.

O app também avisa quando o OneDrive, o Dropbox ou o Google Drive está fechado há pelo menos 20 minutos e, no OneDrive, quando os saves não saem deste PC. Se o app ou o PC fechar durante uma partida, a abertura seguinte diz o que aconteceu com o save ([ADR 0021](docs/adr/0021-espera-pela-loja-e-alerta-de-nuvem.md)).

Por padrão, o app guarda todas as versões de cada save. Em Configurações, é possível manter só as 50, 20 ou 10 mais recentes por jogo ([ADR 0013](docs/adr/0013-limite-opcional-de-versoes.md)) e abrir o app junto com o sistema, só na bandeja. Em Versões, cada item mostra o tamanho, o tempo de jogo naquele momento e qual é igual ao save deste PC; uma versão guardada, com ou sem nome, fica fora desse limite ([ADR 0016](docs/adr/0016-notas-e-versoes-guardadas.md)). Todos os PCs precisam estar atualizados para respeitar as versões guardadas. Os backups locais, feitos antes de cada restauração, abrem pelo botão "Abrir backups deste PC", em Versões.

O modo imersivo (F11, o menu do topo ou Start no controle) usa a tela cheia, esconde o cursor, traz o app de volta quando o jogo fecha e, depois de 90 segundos sem uso, deixa só a arte, o relógio e a música. Em Configurações, é possível abrir o app sempre em tela cheia. L3 no controle, ou `?` no teclado, mostra todos os comandos; nos campos de texto, o controle abre um teclado na tela.

No Windows, ao parar um jogo o app pede que ele feche normalmente. Se continuar aberto após 10 segundos, é possível confirmar o fechamento forçado, que pode danificar o save. O sync espera o grupo de processos terminar e verifica se os arquivos pararam de mudar antes de criar uma nova versão.

O tempo de jogo é somado entre os PCs que usam a mesma pasta de sincronização. Basta apontar a pasta: cada PC grava o próprio arquivo em `SyncGameSave/perfil` e junta os dos outros a cada minuto. O banco em uso (`perfil.db`) fica só na pasta de dados do app. Remover um jogo da biblioteca não apaga o tempo dele. Em Configurações → Sincronização, o app mostra quais PCs entram na soma e avisa quando não consegue ler algum ([ADR 0018](docs/adr/0018-perfil-na-pasta-de-sincronizacao.md)). Em Versões, o tempo continua sendo o do PC que criou a versão.

### Jogos da Steam e da Epic

Em Adicionar jogo → "Importar da Steam e da Epic", o app lista os jogos instalados por essas lojas (só no Windows; na Epic, tanto no launcher novo quanto no antigo). Use **Importar todos** para adicionar de uma vez os jogos reconhecidos das duas lojas. Para incluir jogos fora do catálogo, marque **Incluir não reconhecidos** após revisar a lista, que pode conter programas. Abra a importação novamente após instalar jogos novos. O app verifica as duas lojas a cada abertura e preserva os cadastros existentes. Os jogos importados abrem pela própria loja. Se a Steam estiver fechada, ela abre na bandeja, sem cobrir o app. Se a Steam parar numa pergunta, ou se o jogo demorar mais de 45 segundos para aparecer, o app avisa e oferece ver a loja ou parar de esperar. Quem sincroniza o save depende do jogo:

- **A loja tem o save na nuvem dela:** a loja sincroniza. O app só guarda uma cópia depois de cada partida e nunca troca o save ao abrir. Vale também quando não dá para saber. Na Steam, a ficha pública do jogo na loja ajuda a decidir.
- **A loja não tem:** o app sincroniza, como nos demais jogos.

A escolha pode mudar em Editar jogo. Use a mesma em todos os PCs. Um jogo que já estava na biblioteca pode ser ligado à loja na mesma tela ou na página dele ([ADR 0014](docs/adr/0014-saves-de-jogos-de-lojas.md)).

### Limites conhecidos

- Saves guardados no Registro do Windows não são sincronizados; o app só avisa.
- A descoberta automática do save foi conferida com jogos GameMaker e Unity instalados. A de jogos Unreal só tem teste automatizado.
- "Instalados recentemente" usa a data da pasta do jogo. A data da compra não está nos arquivos da Steam nem da Epic, e mover um jogo de disco pode mudar a data da pasta.
- A Steam só guarda neste PC as conquistas de um jogo depois de abri-lo ou de mostrar a página dele. Sem isso, o app depende do perfil público.
- O progresso das conquistas vem da conta da Steam. O app não lê o da Epic Games, porque o launcher dela não guarda o progresso no PC e o site recusa consultas de programas: esses jogos não mostram contagem. Quem registra as conquistas na loja é o próprio jogo, aberto pela Steam ou pela Epic.
- Emuladores e Steam Deck não são suportados.
- O app não percebe se você desligou o Steam Cloud de um jogo; nesse caso, escolha "Sync Game Save" em Editar jogo.
- Partidas abertas fora do app só são enviadas enquanto ele estiver aberto, mesmo que na bandeja.
- A leitura da Epic foi conferida com o launcher novo (0.139.0), mas o formato dos arquivos dele não é documentado e pode mudar ([ADR 0017](docs/adr/0017-leitura-do-launcher-novo-da-epic.md)). A abertura real pela Steam foi validada; a pela Epic, ainda não.
- O app reconhece uma pergunta da Steam pelo registro dela, que não é documentado. Se o formato mudar, resta o aviso de demora.
- Ainda não foram validados: controle físico (Xbox e PlayStation), a tela cheia da janela real no Windows (só a interface foi testada, no navegador), AppImage em um Ubuntu fora do WSL, busca real de capas no SteamGridDB e a música ambiente por longos períodos.

## Meu progresso

Em Conquistas → **Meu progresso**, o app mostra marcos válidos para qualquer jogo: horas jogadas, jogos na biblioteca, sequência de sincronizações concluídas sem erro e jogos com todas as conquistas da Steam desbloqueadas. O progresso é calculado da biblioteca local e do cache de conquistas; a sequência atual zera quando uma sincronização falha, e o melhor resultado fica guardado.

## Capas

As capas são baixadas uma vez e ficam no cache local (`art` na pasta de dados do app). A Steam é a primeira fonte: o app copia as imagens que ela já guardou neste PC e baixa as que faltam. Uma demonstração sem arte própria usa a do jogo completo. Para os demais jogos, o SteamGridDB é consultado pelo nome quando há uma chave configurada em Configurações → Capas dos jogos. A chave fica só neste PC, no banco local, e nunca volta para a tela.

## Temas

O símbolo, as cores e as opções de logo estudadas estão em [Identidade visual](docs/marca/README.md).

Para instalar um tema, crie `themes/<id>/theme.json` na pasta de dados do app (`%APPDATA%\com.syncgamesave.app\themes` no Windows; `SGS_DATA_DIR` troca a pasta) e escolha o tema em Configurações → Aparência e som:

```json
{
  "name": "Meu tema",
  "author": "Seu nome",
  "version": "1.0.0",
  "min_app_version": "0.1.0",
  "tokens": {
    "--sgs-bg": "#101820",
    "--sgs-text": "#f5f7fa"
  }
}
```

Só os tokens `--sgs-*` (listados em `src/tokens.css`) são aplicados. Nenhum CSS ou JavaScript do tema é executado, e valores com `url()`, `@` ou `;` são recusados. Temas com `min_app_version` maior que a versão do app são ignorados.

## Distribuição

O app é distribuído em [releases no GitHub](https://github.com/dougkusanagi/sync-game-save/releases): instalador NSIS para Windows (português do Brasil, instalação por usuário em `%LOCALAPPDATA%`) e AppImage para Linux (GTK4). Ao abrir, o app procura uma versão nova e mostra o aviso; a instalação fica em Configurações → Sobre.

Cada jogo aberto grava o resultado do sync em `logs/sync-AAAA-MM-DD.log`, dentro da pasta de dados do app (arquivos com mais de 30 dias são apagados). O botão "Abrir pasta dos registros", em Configurações (e em Sobre), abre essa pasta. A central rápida (F1) mostra os avisos recentes e, com um jogo aberto, o botão "Voltar ao jogo" (Windows).

```bash
wails3 package                          # só o instalador do Windows, em bin/ (o makensis precisa estar no PATH)
scripts/release.sh X.Y.Z                # valida, gera os dois instaladores, assina e envia a tag
scripts/release.sh X.Y.Z --publicar     # também publica o release, que chega a todos os PCs
```

Os lançamentos são feitos neste PC, sem GitHub Actions: `scripts/release.sh` roda no Git Bash do Windows, gera o instalador NSIS e, ao mesmo tempo, o AppImage no WSL (`scripts/appimage.sh`). Antes, faça no `main` o commit de versão, com o `changelog/X.Y.Z.md`, e o push dele. O WSL precisa de Go, `wails3`, GCC, GTK 4 e WebKitGTK 6. O AppImage pode não abrir em um Linux mais antigo que o do WSL.

A atualização usa um manifesto assinado com Ed25519 (`latest-wails.json`, [ADR 0009](docs/adr/0009-atualizador-wails-manifesto-assinado.md)). A chave pública fica em `build/updater-public.pem`; as privadas ficam fora do repositório (`MEMORY.md`), e o script confere se elas formam par.

## Protótipo da interface

```bash
cd prototype
bun install
bun run dev
```

Abra `http://localhost:5199`. Detalhes em [prototype/README.md](prototype/README.md).

## Rodar o app e testar

É preciso ter Go, bun e o CLI do Wails (`go install github.com/wailsapp/wails/v3/cmd/wails3@latest`).

```bash
bun install
wails3 dev                 # app Wails + React com recarga
go test ./...              # núcleo, catálogo, biblioteca, conquistas, CLI e serviços do app
bun run e2e                # testes E2E da interface (dados simulados)
bun run e2e:wails          # Windows: app Wails real em WebView2, com a janela fora da tela (SGS_E2E_VISIVEL=1 mostra)
```

`SGS_DATA_DIR` troca a pasta de dados do app (útil para testes sem mexer na sua biblioteca). Na primeira vez, instale o navegador dos testes E2E com `bunx playwright install chromium`. A interface também abre no navegador (`bun run dev`, `http://localhost:1420/?cenario=jogos`) com dados simulados; os cenários são `jogos`, `vazio`, `primeiro-uso`, `conflito`, `save-sumiu`, `pendente` (save que ainda não foi enviado), `nuvem-indisponivel`, `conflito-fora` (os dois lados mudaram sem o jogo aberto), `conflito-ao-fechar`, `outro-pc-novo` e `preview` (com arte, usado na miniatura do README).

### Validação antes do push

O `bun install` ativa o hook `.githooks/pre-push`, que bloqueia o push quando uma validação falha. Para ativar à mão: `git config core.hooksPath .githooks`.

```bash
scripts/validate.sh --quick   # tipos, testes da interface e testes Go, para conferir durante o trabalho
scripts/validate.sh --full    # também os testes E2E; no Windows, inclui o app real (é a que o hook roda)
```

O push também é bloqueado com alterações sem commit ou quando o commit enviado não é o que está em checkout. Um código já aprovado não é validado de novo. Em um clone novo, rode antes `wails3 task common:generate:bindings` e `bun run build`, que geram arquivos fora do git. O hook não cobre o merge feito no site do GitHub.

Os arquivos de `internal/testdata/rust` foram gerados pela versão Rust (ver o README da pasta) e garantem que o app Go lê os dados de quem já usa a v1.x.

## CLI `sgs`

```bash
go run ./cmd/sgs help
go run ./cmd/sgs run --sync-dir <pasta da nuvem> --game "Nome" --save-dir <pasta do save> -- <jogo.exe>
```

O `run` sincroniza antes de abrir, abre o programa, espera ele fechar e envia o save. Uma queda ou um erro do jogo não perde o save: o formato da pasta da nuvem está no [ADR 0003](docs/adr/0003-formato-da-pasta-da-nuvem.md).
