# 0011. Arquivos soltos de save como raízes nos snapshots

- Status: Aceito
- Data: 2026-11-17

## Contexto

A [ADR 0004](0004-varias-pastas-de-save-por-jogo.md) definiu o prefixo lógico para várias pastas de save por jogo, mas deixava fora arquivos soltos de save (`Só pastas são suportadas como raiz; arquivos soltos de save ainda não`). Jogos do catálogo do Ludusavi e jogos adicionados manualmente guardam muitas vezes um único arquivo de save (por exemplo `<winAppData>/Jogo/progresso.sav`) na mesma pasta em que ficam logs ou configurações que não devem entrar no snapshot.

## Decisão

Preservar o formato e as regras da ADR 0004 para pastas e estender `Scan`, `ScanRoots` e `Locate` (`internal/core/index.go`) para aceitar também caminhos que apontam para um único arquivo:

- Quando o caminho com marcador aponta para um arquivo (ex.: `<winAppData>/Jogo/progresso.sav`), a chave no `index.json` e em `files/` é o próprio caminho lógico sem `< > :` (`winAppData/Jogo/progresso.sav`), sem duplicar o nome do arquivo no final.
- Outros arquivos vizinhos na mesma pasta local não entram no índice nem são removidos ao restaurar o snapshot.
- Quando o arquivo ainda não existe no PC de destino durante a restauração, `Locate` resolve a chave exata do prefixo para o caminho real do arquivo e cria as pastas pai necessárias.
- Na interface (`Adicionar jogo`, `Editar jogo` e `Varredura`), o usuário pode escolher tanto pastas quanto arquivos individuais pelo seletor nativo.

## Alternativas

- Sincronizar a pasta inteira onde o arquivo está: copia configurações da máquina, caches ou outros arquivos que não fazem parte do save, e ao restaurar apaga arquivos extras da pasta que não estavam no snapshot.
- Criar um marcador separado na biblioteca para diferenciar arquivo de pasta: exigiria migração de esquema em `library.db` e quebraria a leitura direta por versões anteriores.

## Consequências

- Snapshots existentes continuam idênticos byte a byte; nenhuma migração em `library.db` ou na pasta da nuvem é necessária.
- A ADR 0004 passa a ser complementada por esta decisão no ponto que restringia raízes apenas a pastas.
