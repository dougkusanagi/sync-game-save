# 0019. Descoberta automática do save de jogos fora do catálogo

- Status: Aceito
- Data: 2026-12-26

## Contexto

O app só protegia um save quando o catálogo do Ludusavi ou o usuário indicava a pasta. Jogos pequenos ficavam de fora. O REDO! (Steam 950300) é um caso real: não tem Steam Cloud, o catálogo conhece o jogo sem indicar onde ele salva, e o progresso se perde ao trocar ou formatar o PC. Pela [ADR 0014](0014-saves-de-jogos-de-lojas.md), quando não dava para saber se havia nuvem, o app esperava pela loja.

## Decisão

- Quando o catálogo não acha um save no PC, o app deduz a pasta pelos arquivos do motor do jogo:
  - GameMaker: o nome do projeto, no `data.win`, dá `%LOCALAPPDATA%\<nome>`. Vale mesmo antes da primeira partida, para que um save guardado volte num PC formatado.
  - Unity: o `app.info` dá `LocalLow\<empresa>\<produto>`. Vale só quando há ali um arquivo que não seja registro do motor.
  - Unreal: a pasta do projeto dá `%LOCALAPPDATA%\<projeto>\Saved\SaveGames`. Vale só quando há arquivos.
- A procura roda ao adicionar o jogo, na abertura do app, antes e depois de cada partida de um jogo sem pasta de save.
- Se o motor não ajudar, depois da partida o app procura nas pastas comuns uma com o nome exato do jogo e com arquivos gravados durante a partida.
- A pasta achada entra no jogo sem confirmação, o app avisa e guarda a primeira cópia. Ele nunca troca uma pasta já indicada e recusa pastas com mais de 200 MB.
- A ficha pública da Steam (`IStoreBrowseService/GetItems`, sem chave) diz se o jogo tem Steam Cloud quando o catálogo e a conta deste PC não indicam nuvem. Se a ficha existe e não indica, o sincronizador passa a ser o `app`, também nos jogos que já estão na biblioteca. Sem ficha ou sem internet, continua `loja`. Isto complementa a ADR 0014.

## Alternativas

- Pedir sempre a confirmação do usuário (já existe em "Descobrir onde o jogo salva"): quem não sabe que o save está sem cópia não procura essa tela.
- Adotar qualquer pasta alterada durante a partida: outros programas gravam nas mesmas pastas ao mesmo tempo.
- Manter uma lista própria de jogos: exigiria uma atualização do app para cada jogo.

## Consequências

- O app envia à Steam os números dos jogos da Steam que estão na biblioteca, sem identificar a conta.
- O endereço da ficha não é documentado oficialmente e pode mudar. Se falhar, vale o comportamento anterior.
- Um jogo GameMaker que mudou a pasta de save por conta própria pode ficar com uma pasta sem o save. O usuário corrige em Editar jogo.
- Se o usuário escolher a Steam como sincronizador de um jogo sem Steam Cloud, o app volta a cuidar do save na próxima abertura.
- Saves no Registro do Windows continuam fora.
- GameMaker e Unity foram conferidos com jogos instalados; Unreal, só com teste automatizado.
