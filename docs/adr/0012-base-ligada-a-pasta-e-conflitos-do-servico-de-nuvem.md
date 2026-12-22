# 0012. Base ligada à pasta do jogo e detecção de conflitos do serviço de nuvem

- Status: Aceito
- Data: 2026-12-21

## Contexto

A [ADR 0003](0003-formato-da-pasta-da-nuvem.md) (mantida pela [0007](0007-identificadores-snapshots.md)) compara base, save local e `head.json`. Na revisão final do plano, testes mostraram casos em que essa comparação falhava ou decidia sem o usuário:

- Renomear um jogo ou trocar a pasta de sincronização mudava a pasta do jogo, mas a base antiga continuava valendo. O app tentava restaurar uma versão que não existia e recusava abrir o jogo; as versões antigas sumiam da lista.
- Se o save sumia deste PC (ex.: jogo reinstalado), o jogo abria sem save e sem aviso, mesmo com uma versão guardada.
- Dois PCs que jogam sem se ver geram duas versões de `head.json`. O serviço de nuvem mantém uma e guarda a outra como cópia de conflito. O PC da cópia trocava o próprio progresso pelo do outro sem perguntar. A ADR 0003 já registrava essa pendência.

## Decisão

- `base.json` (local, fora da nuvem) guarda também `game_dir`, a pasta da nuvem em que foi gravada. Em outra pasta, a base é ignorada. Arquivos sem o campo continuam valendo.
- Sem `head.json`, não há o que restaurar: o save local é enviado como nova versão.
- O nome da pasta do jogo na nuvem não muda ao renomear o jogo. Ele fica em `settings` (`sync_folder:<id>`) no `library.db`. Se a pasta atual ainda não existe, o jogo passa a usar a do nome novo. Dois jogos não podem usar a mesma pasta.
- Save ausente neste PC com versão na nuvem passa a ser um conflito. Abrir sem o save não envia nada, para não apagar o progresso dos outros PCs.
- Arquivos `head*.json` diferentes de `head.json` são lidos como cópias de conflito. Se uma delas aponta para a base deste PC e o `head.json` mudou, o usuário escolhe. As cópias resolvidas são apagadas; as versões ficam em `snapshots/`.
- `lock.json` ou `base.json` ilegível não impede abrir o jogo: a trava conta como abandonada, e a base, como desconhecida.
- Entre processos do mesmo PC (app e `sgs`), uma trava de arquivo do sistema, em `<cache do usuário>/SyncGameSave/guard`, reserva o jogo. O sistema a solta se o processo cair.

## Alternativas

- Guardar a versão anterior (`parent`) em `head.json` e comparar as linhagens: detectaria divergências mesmo sem a cópia de conflito, mas muda o formato lido por versões antigas do app em outros PCs.
- Renomear a pasta na nuvem junto com o jogo: os outros PCs, que usam o nome antigo, perderiam o histórico.
- Usar `lock.json` entre processos do mesmo PC: depois de uma queda, o jogo ficaria preso até a trava vencer.

## Consequências

- O formato da pasta da nuvem não muda. Versões antigas do app continuam lendo e gravando.
- Mudar a pasta de sincronização para outro caminho com os mesmos dados não pergunta nada se os saves forem iguais; se forem diferentes, pergunta.
- A detecção depende de o serviço criar a cópia com um nome que comece com `head` e termine com `.json`. Um serviço que só sobrescreve o arquivo não é detectado; as duas versões continuam em `snapshots/`.
- A checagem e a gravação de `lock.json` entre PCs continuam não atômicas.
